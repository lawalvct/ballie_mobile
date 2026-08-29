import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';

import { getDatabase } from '@/database';
import {
  MAX_PRODUCT_IMAGE_BYTES,
  type ProductMediaDraft,
} from '@/features/inventory/product-media-picker';

export type CategoryImageOutboxItem = {
  clientMediaUuid: string;
  categorySyncUuid: string;
  localUri: string;
  mimeType: string;
  fileName: string;
  byteSize: number;
  status: 'pending' | 'uploading' | 'failed';
  attempts: number;
  error: string | null;
};

type CategoryImageRow = {
  client_media_uuid: string;
  category_sync_uuid: string;
  local_uri: string;
  mime_type: string;
  file_name: string;
  byte_size: number;
  status: CategoryImageOutboxItem['status'];
  attempts: number;
  last_error: string | null;
};

function fromRow(row: CategoryImageRow): CategoryImageOutboxItem {
  return {
    clientMediaUuid: row.client_media_uuid,
    categorySyncUuid: row.category_sync_uuid,
    localUri: row.local_uri,
    mimeType: row.mime_type,
    fileName: row.file_name,
    byteSize: row.byte_size,
    status: row.status,
    attempts: row.attempts,
    error: row.last_error,
  };
}

async function imageDirectory(scopeKey: string, categorySyncUuid: string): Promise<string> {
  if (!FileSystem.documentDirectory) throw new Error('Category image storage is unavailable.');
  const scopeHash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, scopeKey);
  const directory = `${FileSystem.documentDirectory}category-media-v1/${scopeHash.slice(0, 24)}/${categorySyncUuid}/`;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  return directory;
}

async function removeFiles(uris: string[]): Promise<void> {
  await Promise.all(
    uris.map((uri) => FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => null)),
  );
}

export async function enqueueCategoryImage(input: {
  scopeKey: string;
  categorySyncUuid: string;
  draft: ProductMediaDraft;
}): Promise<void> {
  const directory = await imageDirectory(input.scopeKey, input.categorySyncUuid);
  const localUri = `${directory}${input.draft.clientMediaUuid}.jpg`;
  await FileSystem.copyAsync({ from: input.draft.uri, to: localUri });
  try {
    const info = await FileSystem.getInfoAsync(localUri);
    const byteSize = info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;
    if (!byteSize || byteSize > MAX_PRODUCT_IMAGE_BYTES) {
      throw new Error('The category image could not be prepared below 2 MB.');
    }

    const db = await getDatabase();
    const replaced = await db.getAllAsync<{ local_uri: string }>(
      `SELECT local_uri FROM category_image_outbox
       WHERE scope_key = ? AND category_sync_uuid = ?`,
      input.scopeKey,
      input.categorySyncUuid,
    );
    const now = new Date().toISOString();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `DELETE FROM category_image_outbox WHERE scope_key = ? AND category_sync_uuid = ?`,
        input.scopeKey,
        input.categorySyncUuid,
      );
      await db.runAsync(
        `INSERT INTO category_image_outbox
          (scope_key, client_media_uuid, category_sync_uuid, local_uri, mime_type,
           file_name, byte_size, status, attempts, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?)`,
        input.scopeKey,
        input.draft.clientMediaUuid,
        input.categorySyncUuid,
        localUri,
        input.draft.mimeType,
        input.draft.fileName,
        byteSize,
        now,
        now,
      );
    });
    await removeFiles(replaced.map((row) => row.local_uri).filter((uri) => uri !== localUri));
  } catch (error) {
    await removeFiles([localUri]);
    throw error;
  }
}

export async function listCategoryImageOutbox(
  scopeKey: string,
  categorySyncUuid?: string,
): Promise<CategoryImageOutboxItem[]> {
  const db = await getDatabase();
  const rows = categorySyncUuid
    ? await db.getAllAsync<CategoryImageRow>(
        `SELECT client_media_uuid, category_sync_uuid, local_uri, mime_type, file_name,
                byte_size, status, attempts, last_error
         FROM category_image_outbox WHERE scope_key = ? AND category_sync_uuid = ?
         ORDER BY created_at DESC`,
        scopeKey,
        categorySyncUuid,
      )
    : await db.getAllAsync<CategoryImageRow>(
        `SELECT client_media_uuid, category_sync_uuid, local_uri, mime_type, file_name,
                byte_size, status, attempts, last_error
         FROM category_image_outbox
         WHERE scope_key = ? AND status IN ('pending', 'failed', 'uploading')
         ORDER BY created_at`,
        scopeKey,
      );
  return rows.map(fromRow);
}

export async function removeCategoryImageOutboxItem(
  scopeKey: string,
  clientMediaUuid: string,
): Promise<void> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ local_uri: string }>(
    `SELECT local_uri FROM category_image_outbox
     WHERE scope_key = ? AND client_media_uuid = ?`,
    scopeKey,
    clientMediaUuid,
  );
  await db.runAsync(
    `DELETE FROM category_image_outbox WHERE scope_key = ? AND client_media_uuid = ?`,
    scopeKey,
    clientMediaUuid,
  );
  if (row?.local_uri) await removeFiles([row.local_uri]);
}

export async function beginCategoryImageUpload(scopeKey: string, id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE category_image_outbox SET status = 'uploading', attempts = attempts + 1,
       last_error = NULL, updated_at = ? WHERE scope_key = ? AND client_media_uuid = ?`,
    new Date().toISOString(),
    scopeKey,
    id,
  );
}

export async function failCategoryImageUpload(
  scopeKey: string,
  id: string,
  message: string,
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE category_image_outbox SET status = 'failed', last_error = ?, updated_at = ?
     WHERE scope_key = ? AND client_media_uuid = ?`,
    message.slice(0, 1000),
    new Date().toISOString(),
    scopeKey,
    id,
  );
}

export async function completeCategoryImageUpload(scopeKey: string, id: string): Promise<void> {
  await removeCategoryImageOutboxItem(scopeKey, id);
}

export async function resetInterruptedCategoryImageUploads(scopeKey: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE category_image_outbox SET status = 'pending', updated_at = ?
     WHERE scope_key = ? AND status = 'uploading'`,
    new Date().toISOString(),
    scopeKey,
  );
}
