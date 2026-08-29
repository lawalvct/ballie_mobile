import * as FileSystem from 'expo-file-system/legacy';

import { getApiErrorMessage } from '@/api/client';
import { uploadCategoryImage } from '@/api/category-media';
import { getDatabase } from '@/database';
import {
  beginCategoryImageUpload,
  completeCategoryImageUpload,
  failCategoryImageUpload,
  listCategoryImageOutbox,
  resetInterruptedCategoryImageUploads,
} from '@/database/category-image-outbox';
import { searchTextFor } from '@/sync/reconciliation';

export async function processCategoryImageOutbox(
  scopeKey: string,
  tenantSlug: string,
): Promise<void> {
  const db = await getDatabase();
  await resetInterruptedCategoryImageUploads(scopeKey);
  const items = await listCategoryImageOutbox(scopeKey);

  for (const item of items) {
    const category = await db.getFirstAsync<{ sync_status: string; payload_json: string }>(
      `SELECT sync_status, payload_json FROM sync_records_v2
       WHERE scope_key = ? AND table_name = 'product_categories' AND sync_uuid = ?`,
      scopeKey,
      item.categorySyncUuid,
    );
    if (!category || category.sync_status !== 'synced') continue;

    const info = await FileSystem.getInfoAsync(item.localUri);
    if (!info.exists) {
      await failCategoryImageUpload(
        scopeKey,
        item.clientMediaUuid,
        'The saved category image is no longer available on this device.',
      );
      continue;
    }

    await beginCategoryImageUpload(scopeKey, item.clientMediaUuid);
    try {
      const uploaded = await uploadCategoryImage({ tenantSlug, item });
      const current = JSON.parse(category.payload_json) as Record<string, unknown>;
      const merged = { ...current, image_url: uploaded.image_url };
      await db.runAsync(
        `UPDATE sync_records_v2 SET payload_json = ?, search_text = ?,
           server_version = COALESCE(?, server_version), updated_at = ?
         WHERE scope_key = ? AND table_name = 'product_categories' AND sync_uuid = ?`,
        JSON.stringify(merged),
        searchTextFor(merged),
        typeof uploaded.server_version === 'number' ? uploaded.server_version : null,
        uploaded.updated_at ?? new Date().toISOString(),
        scopeKey,
        item.categorySyncUuid,
      );
      await completeCategoryImageUpload(scopeKey, item.clientMediaUuid);
    } catch (error) {
      await failCategoryImageUpload(scopeKey, item.clientMediaUuid, getApiErrorMessage(error));
    }
  }
}
