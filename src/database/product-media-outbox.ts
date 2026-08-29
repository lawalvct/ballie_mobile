import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';

import { getDatabase } from '@/database';
import {
  MAX_PRODUCT_IMAGE_BYTES,
  type ProductMediaDraft,
  type ProductMediaRole,
} from '@/features/inventory/product-media-picker';

export type ProductMediaOutboxItem = {
  clientMediaUuid: string;
  productSyncUuid: string;
  role: ProductMediaRole;
  localUri: string;
  mimeType: string;
  fileName: string;
  byteSize: number;
  sortOrder: number;
  status: 'pending' | 'uploading' | 'failed';
  attempts: number;
  error: string | null;
};

type ProductMediaRow = {
  client_media_uuid: string;
  product_sync_uuid: string;
  role: ProductMediaRole;
  local_uri: string;
  mime_type: string;
  file_name: string;
  byte_size: number;
  sort_order: number;
  status: ProductMediaOutboxItem['status'];
  attempts: number;
  last_error: string | null;
};

function fromRow(row: ProductMediaRow): ProductMediaOutboxItem {
  return {
    clientMediaUuid: row.client_media_uuid,
    productSyncUuid: row.product_sync_uuid,
    role: row.role,
    localUri: row.local_uri,
    mimeType: row.mime_type,
    fileName: row.file_name,
    byteSize: row.byte_size,
    sortOrder: row.sort_order,
    status: row.status,
    attempts: row.attempts,
    error: row.last_error,
  };
}

async function mediaDirectory(scopeKey: string, productSyncUuid: string): Promise<string> {
  if (!FileSystem.documentDirectory) throw new Error('Product photo storage is unavailable.');
  const scopeHash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, scopeKey);
  const directory = `${FileSystem.documentDirectory}product-media-v1/${scopeHash.slice(0, 24)}/${productSyncUuid}/`;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  return directory;
}

async function removeFiles(uris: string[]): Promise<void> {
  await Promise.all(uris.map((uri) => FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => null)));
}

export async function enqueueProductMedia(input: {
  scopeKey: string;
  productSyncUuid: string;
  drafts: ProductMediaDraft[];
}): Promise<void> {
  if (input.drafts.length === 0) return;
  const directory = await mediaDirectory(input.scopeKey, input.productSyncUuid);
  const persisted: { draft: ProductMediaDraft; uri: string }[] = [];
  try {
    for (const draft of input.drafts) {
      const uri = `${directory}${draft.clientMediaUuid}.jpg`;
      await FileSystem.copyAsync({ from: draft.uri, to: uri });
      const info = await FileSystem.getInfoAsync(uri);
      const byteSize = info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;
      if (!byteSize || byteSize > MAX_PRODUCT_IMAGE_BYTES) {
        throw new Error('A selected product photo could not be prepared below 2 MB.');
      }
      persisted.push({ draft: { ...draft, byteSize }, uri });
    }

    const db = await getDatabase();
    const hasPrimary = persisted.some(({ draft }) => draft.role === 'primary');
    const replacedPrimary = hasPrimary
      ? await db.getAllAsync<{ local_uri: string }>(
          `SELECT local_uri FROM product_media_outbox
           WHERE scope_key = ? AND product_sync_uuid = ? AND role = 'primary'`,
          input.scopeKey,
          input.productSyncUuid,
        )
      : [];
    const now = new Date().toISOString();
    await db.withTransactionAsync(async () => {
      if (hasPrimary) {
        await db.runAsync(
          `DELETE FROM product_media_outbox
           WHERE scope_key = ? AND product_sync_uuid = ? AND role = 'primary'`,
          input.scopeKey,
          input.productSyncUuid,
        );
      }
      for (const [index, entry] of persisted.entries()) {
        const sortOrder = entry.draft.role === 'gallery' ? index : 0;
        await db.runAsync(
          `INSERT INTO product_media_outbox
            (scope_key, client_media_uuid, product_sync_uuid, role, local_uri, mime_type,
             file_name, byte_size, sort_order, status, attempts, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?)
           ON CONFLICT (scope_key, client_media_uuid) DO UPDATE SET
             product_sync_uuid = excluded.product_sync_uuid,
             role = excluded.role,
             local_uri = excluded.local_uri,
             mime_type = excluded.mime_type,
             file_name = excluded.file_name,
             byte_size = excluded.byte_size,
             sort_order = excluded.sort_order,
             status = 'pending', attempts = 0, last_error = NULL, updated_at = excluded.updated_at`,
          input.scopeKey,
          entry.draft.clientMediaUuid,
          input.productSyncUuid,
          entry.draft.role,
          entry.uri,
          entry.draft.mimeType,
          entry.draft.fileName,
          entry.draft.byteSize,
          sortOrder,
          now,
          now,
        );
      }
    });
    await removeFiles(replacedPrimary.map((row) => row.local_uri).filter(
      (uri) => !persisted.some((entry) => entry.uri === uri),
    ));
  } catch (error) {
    await removeFiles(persisted.map((entry) => entry.uri));
    throw error;
  }
}

export async function listProductMediaOutbox(
  scopeKey: string,
  productSyncUuid?: string,
): Promise<ProductMediaOutboxItem[]> {
  const db = await getDatabase();
  const rows = productSyncUuid
    ? await db.getAllAsync<ProductMediaRow>(
        `SELECT client_media_uuid, product_sync_uuid, role, local_uri, mime_type, file_name,
                byte_size, sort_order, status, attempts, last_error
         FROM product_media_outbox
         WHERE scope_key = ? AND product_sync_uuid = ?
         ORDER BY role DESC, sort_order, created_at`,
        scopeKey,
        productSyncUuid,
      )
    : await db.getAllAsync<ProductMediaRow>(
        `SELECT client_media_uuid, product_sync_uuid, role, local_uri, mime_type, file_name,
                byte_size, sort_order, status, attempts, last_error
         FROM product_media_outbox
         WHERE scope_key = ? AND status IN ('pending', 'failed', 'uploading')
         ORDER BY created_at`,
        scopeKey,
      );
  return rows.map(fromRow);
}

export async function removeProductMediaOutboxItem(
  scopeKey: string,
  clientMediaUuid: string,
): Promise<void> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ local_uri: string }>(
    `SELECT local_uri FROM product_media_outbox WHERE scope_key = ? AND client_media_uuid = ?`,
    scopeKey,
    clientMediaUuid,
  );
  await db.runAsync(
    `DELETE FROM product_media_outbox WHERE scope_key = ? AND client_media_uuid = ?`,
    scopeKey,
    clientMediaUuid,
  );
  if (row?.local_uri) await removeFiles([row.local_uri]);
}

export async function beginProductMediaUpload(
  scopeKey: string,
  clientMediaUuid: string,
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE product_media_outbox SET status = 'uploading', attempts = attempts + 1,
       last_error = NULL, updated_at = ? WHERE scope_key = ? AND client_media_uuid = ?`,
    new Date().toISOString(),
    scopeKey,
    clientMediaUuid,
  );
}

export async function failProductMediaUpload(
  scopeKey: string,
  clientMediaUuid: string,
  message: string,
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE product_media_outbox SET status = 'failed', last_error = ?, updated_at = ?
     WHERE scope_key = ? AND client_media_uuid = ?`,
    message.slice(0, 1000),
    new Date().toISOString(),
    scopeKey,
    clientMediaUuid,
  );
}

export async function completeProductMediaUpload(
  scopeKey: string,
  clientMediaUuid: string,
): Promise<void> {
  await removeProductMediaOutboxItem(scopeKey, clientMediaUuid);
}

export async function resetInterruptedProductMediaUploads(scopeKey: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE product_media_outbox SET status = 'pending', updated_at = ?
     WHERE scope_key = ? AND status = 'uploading'`,
    new Date().toISOString(),
    scopeKey,
  );
}
