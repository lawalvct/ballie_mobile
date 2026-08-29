import * as FileSystem from 'expo-file-system/legacy';

import { getApiErrorMessage } from '@/api/client';
import { uploadProductMedia, type ProductMediaUploadResponse } from '@/api/product-media';
import { getDatabase } from '@/database';
import {
  beginProductMediaUpload,
  completeProductMediaUpload,
  failProductMediaUpload,
  listProductMediaOutbox,
  resetInterruptedProductMediaUploads,
  type ProductMediaOutboxItem,
} from '@/database/product-media-outbox';
import { searchTextFor } from '@/sync/reconciliation';

function mergeUploadedMedia(
  payload: Record<string, unknown>,
  item: ProductMediaOutboxItem,
  uploaded: ProductMediaUploadResponse,
): Record<string, unknown> {
  if (item.role === 'primary') return { ...payload, image_url: uploaded.image_url };

  const current = Array.isArray(payload.gallery_images)
    ? payload.gallery_images.filter((image): image is Record<string, unknown> =>
        Boolean(image) && typeof image === 'object',
      )
    : [];
  const nextImage = {
    id: uploaded.id ?? null,
    client_media_uuid: uploaded.client_media_uuid,
    image_url: uploaded.image_url,
    sort_order: uploaded.sort_order ?? item.sortOrder,
  };
  return {
    ...payload,
    gallery_images: [
      ...current.filter((image) => image.client_media_uuid !== uploaded.client_media_uuid),
      nextImage,
    ],
  };
}

export async function processProductMediaOutbox(
  scopeKey: string,
  tenantSlug: string,
): Promise<void> {
  const db = await getDatabase();
  await resetInterruptedProductMediaUploads(scopeKey);
  const items = await listProductMediaOutbox(scopeKey);

  for (const item of items) {
    const product = await db.getFirstAsync<{ sync_status: string; payload_json: string }>(
      `SELECT sync_status, payload_json FROM sync_records_v2
       WHERE scope_key = ? AND table_name = 'products' AND sync_uuid = ?`,
      scopeKey,
      item.productSyncUuid,
    );
    // A photo is uploaded only after the product mutation is acknowledged. If
    // the product is pending, failed, or conflicted, keep the durable file for a later sync.
    if (!product || product.sync_status !== 'synced') continue;

    const info = await FileSystem.getInfoAsync(item.localUri);
    if (!info.exists) {
      await failProductMediaUpload(
        scopeKey,
        item.clientMediaUuid,
        'The saved photo file is no longer available on this device.',
      );
      continue;
    }

    await beginProductMediaUpload(scopeKey, item.clientMediaUuid);
    try {
      const uploaded = await uploadProductMedia({ tenantSlug, item });
      const current = JSON.parse(product.payload_json) as Record<string, unknown>;
      const merged = mergeUploadedMedia(current, item, uploaded);
      await db.runAsync(
        `UPDATE sync_records_v2 SET payload_json = ?, search_text = ?,
           server_version = COALESCE(?, server_version), updated_at = ?
         WHERE scope_key = ? AND table_name = 'products' AND sync_uuid = ?`,
        JSON.stringify(merged),
        searchTextFor(merged),
        typeof uploaded.server_version === 'number' ? uploaded.server_version : null,
        uploaded.updated_at ?? new Date().toISOString(),
        scopeKey,
        item.productSyncUuid,
      );
      await completeProductMediaUpload(scopeKey, item.clientMediaUuid);
    } catch (error) {
      await failProductMediaUpload(scopeKey, item.clientMediaUuid, getApiErrorMessage(error));
    }
  }
}
