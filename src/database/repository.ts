import * as Crypto from 'expo-crypto';

import { enqueueMutation, getDatabase } from '@/database';

export type LocalSyncStatus = 'draft' | 'pending' | 'synced' | 'failed' | 'conflict';

export type LocalRecord<T extends Record<string, unknown> = Record<string, unknown>> = {
  syncUuid: string;
  serverId: string | null;
  serverVersion: number | null;
  syncStatus: LocalSyncStatus;
  data: T;
  updatedAt: string | null;
};

export type RecordSummary = {
  total: number;
  active: number;
  outstanding: number;
};

function searchable(data: Record<string, unknown>): string {
  return Object.values(data)
    .filter((value) => typeof value === 'string' || typeof value === 'number')
    .join(' ')
    .toLocaleLowerCase();
}

export async function listRecords<T extends Record<string, unknown>>(
  scopeKey: string,
  table: string,
  search = '',
  limit = 100,
): Promise<LocalRecord<T>[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    sync_uuid: string;
    server_id: string | null;
    server_version: number | null;
    payload_json: string;
    sync_status: LocalSyncStatus;
    updated_at: string | null;
  }>(
    `SELECT sync_uuid, server_id, server_version, payload_json, sync_status, updated_at
     FROM sync_records_v2
     WHERE scope_key = ? AND table_name = ? AND search_text LIKE ?
     ORDER BY updated_at DESC, rowid DESC LIMIT ?`,
    scopeKey,
    table,
    `%${search.toLocaleLowerCase()}%`,
    limit,
  );

  return rows.map((row) => ({
    syncUuid: row.sync_uuid,
    serverId: row.server_id,
    serverVersion: row.server_version,
    syncStatus: row.sync_status,
    data: JSON.parse(row.payload_json) as T,
    updatedAt: row.updated_at,
  }));
}

export async function listAllRecords<T extends Record<string, unknown>>(
  scopeKey: string,
  table: string,
  search = '',
): Promise<LocalRecord<T>[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    sync_uuid: string;
    server_id: string | null;
    server_version: number | null;
    payload_json: string;
    sync_status: LocalSyncStatus;
    updated_at: string | null;
  }>(
    `SELECT sync_uuid, server_id, server_version, payload_json, sync_status, updated_at
     FROM sync_records_v2
     WHERE scope_key = ? AND table_name = ? AND search_text LIKE ?
     ORDER BY updated_at DESC, rowid DESC`,
    scopeKey,
    table,
    `%${search.toLocaleLowerCase()}%`,
  );

  return rows.map((row) => ({
    syncUuid: row.sync_uuid,
    serverId: row.server_id,
    serverVersion: row.server_version,
    syncStatus: row.sync_status,
    data: JSON.parse(row.payload_json) as T,
    updatedAt: row.updated_at,
  }));
}

export async function getRecord<T extends Record<string, unknown>>(
  scopeKey: string,
  table: string,
  syncUuid: string,
): Promise<LocalRecord<T> | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    sync_uuid: string;
    server_id: string | null;
    server_version: number | null;
    payload_json: string;
    sync_status: LocalSyncStatus;
    updated_at: string | null;
  }>(
    `SELECT sync_uuid, server_id, server_version, payload_json, sync_status, updated_at
     FROM sync_records_v2 WHERE scope_key = ? AND table_name = ? AND sync_uuid = ?`,
    scopeKey,
    table,
    syncUuid,
  );
  return row
    ? {
        syncUuid: row.sync_uuid,
        serverId: row.server_id,
        serverVersion: row.server_version,
        syncStatus: row.sync_status,
        data: JSON.parse(row.payload_json) as T,
        updatedAt: row.updated_at,
      }
    : null;
}

export async function countRecords(scopeKey: string, table: string): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ total: number }>(
    'SELECT COUNT(*) AS total FROM sync_records_v2 WHERE scope_key = ? AND table_name = ?',
    scopeKey,
    table,
  );
  return Number(row?.total ?? 0);
}

export async function getRecordSummary(scopeKey: string, table: string): Promise<RecordSummary> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    total: number;
    active: number;
    outstanding: number;
  }>(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE
         WHEN LOWER(COALESCE(json_extract(payload_json, '$.status'), 'active')) = 'active' THEN 1
         ELSE 0
       END) AS active,
       SUM(CASE
         WHEN CAST(COALESCE(json_extract(payload_json, '$.outstanding_balance'), 0) AS REAL) > 0
         THEN CAST(COALESCE(json_extract(payload_json, '$.outstanding_balance'), 0) AS REAL)
         ELSE 0
       END) AS outstanding
     FROM sync_records_v2
     WHERE scope_key = ? AND table_name = ?`,
    scopeKey,
    table,
  );
  return {
    total: Number(row?.total ?? 0),
    active: Number(row?.active ?? 0),
    outstanding: Number(row?.outstanding ?? 0),
  };
}

export async function saveOfflineRecord(input: {
  scopeKey: string;
  table: string;
  data: Record<string, unknown>;
  syncUuid?: string;
  serverVersion?: number | null;
  action?: 'create' | 'update';
}): Promise<string> {
  const db = await getDatabase();
  const syncUuid = input.syncUuid ?? Crypto.randomUUID();
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    let persistedData = input.data;
    if (input.syncUuid) {
      const existing = await db.getFirstAsync<{ payload_json: string }>(
        `SELECT payload_json FROM sync_records_v2
         WHERE scope_key = ? AND table_name = ? AND sync_uuid = ?`,
        input.scopeKey,
        input.table,
        syncUuid,
      );
      if (existing) {
        try {
          persistedData = {
            ...(JSON.parse(existing.payload_json) as Record<string, unknown>),
            ...input.data,
          };
        } catch {
          // A malformed cached payload should not prevent the user's edit from being saved.
        }
      }
    }
    const data = { ...persistedData, sync_uuid: syncUuid, updated_at: now };

    await db.runAsync(
      `INSERT INTO sync_records_v2
        (scope_key, table_name, sync_uuid, server_version, payload_json, search_text, sync_status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)
       ON CONFLICT (scope_key, table_name, sync_uuid) DO UPDATE SET
        payload_json = excluded.payload_json, search_text = excluded.search_text,
        sync_status = 'pending', updated_at = excluded.updated_at`,
      input.scopeKey,
      input.table,
      syncUuid,
      input.serverVersion ?? null,
      JSON.stringify(data),
      searchable(data),
      now,
    );
    await enqueueMutation({
      scopeKey: input.scopeKey,
      table: input.table,
      action: input.action ?? (input.syncUuid ? 'update' : 'create'),
      syncUuid,
      data: input.data,
      baseServerVersion: input.serverVersion,
    });
  });

  return syncUuid;
}

export async function saveOfflineCreateOnlyRecord(input: {
  scopeKey: string;
  table: string;
  data: Record<string, unknown>;
  syncUuid?: string;
}): Promise<string> {
  if (!input.syncUuid) {
    return saveOfflineRecord({ ...input, action: 'create' });
  }

  const db = await getDatabase();
  const syncUuid = input.syncUuid;
  const now = new Date().toISOString();
  const data = { ...input.data, sync_uuid: input.syncUuid, updated_at: now };
  await db.withTransactionAsync(async () => {
    const result = await db.runAsync(
      `UPDATE outbox_v2 SET data_json = ?, status = 'pending', last_error = NULL, updated_at = ?
       WHERE scope_key = ? AND table_name = ? AND sync_uuid = ? AND action = 'create'
         AND status IN ('pending', 'failed', 'conflict')`,
      JSON.stringify(input.data),
      now,
      input.scopeKey,
      input.table,
      syncUuid,
    );
    if (result.changes === 0) throw new Error('Synced documents cannot be edited offline.');
    await db.runAsync(
      `UPDATE sync_records_v2 SET payload_json = ?, search_text = ?, sync_status = 'pending', updated_at = ?
       WHERE scope_key = ? AND table_name = ? AND sync_uuid = ?`,
      JSON.stringify(data),
      searchable(data),
      now,
      input.scopeKey,
      input.table,
      syncUuid,
    );
  });
  return syncUuid;
}

export async function getSyncCounts(scopeKey: string): Promise<{
  pending: number;
  failed: number;
  conflicts: number;
}> {
  const db = await getDatabase();
  const outbox = await db.getFirstAsync<{ pending: number; failed: number }>(
    `SELECT
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
     FROM outbox_v2 WHERE scope_key = ?`,
    scopeKey,
  );
  const media = await db.getFirstAsync<{ pending: number; failed: number }>(
    `SELECT
      SUM(CASE WHEN status IN ('pending', 'uploading') THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
     FROM product_media_outbox WHERE scope_key = ?`,
    scopeKey,
  );
  const categoryMedia = await db.getFirstAsync<{ pending: number; failed: number }>(
    `SELECT
      SUM(CASE WHEN status IN ('pending', 'uploading') THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
     FROM category_image_outbox WHERE scope_key = ?`,
    scopeKey,
  );
  const conflict = await db.getFirstAsync<{ total: number }>(
    'SELECT COUNT(*) AS total FROM sync_conflicts_v2 WHERE scope_key = ? AND resolved_at IS NULL',
    scopeKey,
  );
  return {
    pending:
      Number(outbox?.pending ?? 0) +
      Number(media?.pending ?? 0) +
      Number(categoryMedia?.pending ?? 0),
    failed:
      Number(outbox?.failed ?? 0) + Number(media?.failed ?? 0) + Number(categoryMedia?.failed ?? 0),
    conflicts: Number(conflict?.total ?? 0),
  };
}

export type OutboxItem = {
  id: string;
  table: string;
  action: string;
  syncUuid: string;
  status: string;
  attempts: number;
  error: string | null;
  updatedAt: string;
};

export async function getOutboxItem(
  scopeKey: string,
  table: string,
  syncUuid: string,
): Promise<OutboxItem | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    client_mutation_id: string;
    table_name: string;
    action: string;
    sync_uuid: string;
    status: string;
    attempts: number;
    last_error: string | null;
    updated_at: string;
  }>(
    `SELECT client_mutation_id, table_name, action, sync_uuid, status, attempts,
      last_error, updated_at
     FROM outbox_v2
     WHERE scope_key = ? AND table_name = ? AND sync_uuid = ?
     ORDER BY updated_at DESC LIMIT 1`,
    scopeKey,
    table,
    syncUuid,
  );

  return row
    ? {
        id: row.client_mutation_id,
        table: row.table_name,
        action: row.action,
        syncUuid: row.sync_uuid,
        status: row.status,
        attempts: row.attempts,
        error: row.last_error,
        updatedAt: row.updated_at,
      }
    : null;
}

export async function retryFailedOutboxRecord(
  scopeKey: string,
  table: string,
  syncUuid: string,
): Promise<boolean> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  let retried = false;

  await db.withTransactionAsync(async () => {
    const result = await db.runAsync(
      `UPDATE outbox_v2
       SET status = 'pending', last_error = NULL, updated_at = ?
       WHERE scope_key = ? AND table_name = ? AND sync_uuid = ? AND status = 'failed'`,
      now,
      scopeKey,
      table,
      syncUuid,
    );
    retried = result.changes > 0;
    if (retried) {
      await db.runAsync(
        `UPDATE sync_records_v2 SET sync_status = 'pending', updated_at = ?
         WHERE scope_key = ? AND table_name = ? AND sync_uuid = ? AND sync_status = 'failed'`,
        now,
        scopeKey,
        table,
        syncUuid,
      );
    }
  });

  return retried;
}

export async function listOutbox(scopeKey: string): Promise<OutboxItem[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    client_mutation_id: string;
    table_name: string;
    action: string;
    sync_uuid: string;
    status: string;
    attempts: number;
    last_error: string | null;
    updated_at: string;
  }>(
    `SELECT client_mutation_id, table_name, action, sync_uuid, status, attempts, last_error, updated_at
      FROM outbox_v2 WHERE scope_key = ? AND status <> 'sent' ORDER BY updated_at DESC LIMIT 500`,
    scopeKey,
  );
  const media = await db.getAllAsync<{
    client_media_uuid: string;
    product_sync_uuid: string;
    status: string;
    attempts: number;
    last_error: string | null;
    updated_at: string;
  }>(
    `SELECT client_media_uuid, product_sync_uuid, status, attempts, last_error, updated_at
     FROM product_media_outbox WHERE scope_key = ? ORDER BY updated_at DESC LIMIT 500`,
    scopeKey,
  );
  const categoryMedia = await db.getAllAsync<{
    client_media_uuid: string;
    category_sync_uuid: string;
    status: string;
    attempts: number;
    last_error: string | null;
    updated_at: string;
  }>(
    `SELECT client_media_uuid, category_sync_uuid, status, attempts, last_error, updated_at
     FROM category_image_outbox WHERE scope_key = ? ORDER BY updated_at DESC LIMIT 500`,
    scopeKey,
  );
  return [
    ...rows.map((row) => ({
      id: row.client_mutation_id,
      table: row.table_name,
      action: row.action,
      syncUuid: row.sync_uuid,
      status: row.status,
      attempts: row.attempts,
      error: row.last_error,
      updatedAt: row.updated_at,
    })),
    ...media.map((row) => ({
      id: `media:${row.client_media_uuid}`,
      table: 'products',
      action: 'upload photo',
      syncUuid: row.product_sync_uuid,
      status: row.status,
      attempts: row.attempts,
      error: row.last_error,
      updatedAt: row.updated_at,
    })),
    ...categoryMedia.map((row) => ({
      id: `category-media:${row.client_media_uuid}`,
      table: 'product_categories',
      action: 'upload image',
      syncUuid: row.category_sync_uuid,
      status: row.status,
      attempts: row.attempts,
      error: row.last_error,
      updatedAt: row.updated_at,
    })),
  ].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export type ConflictItem = {
  id: number;
  table: string;
  syncUuid: string;
  server: Record<string, unknown> | null;
  createdAt: string;
};

export async function listConflicts(scopeKey: string): Promise<ConflictItem[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: number;
    table_name: string;
    sync_uuid: string;
    server_json: string | null;
    created_at: string;
  }>(
    `SELECT id, table_name, sync_uuid, server_json, created_at FROM sync_conflicts_v2
     WHERE scope_key = ? AND resolved_at IS NULL ORDER BY created_at DESC`,
    scopeKey,
  );
  return rows.map((row) => ({
    id: row.id,
    table: row.table_name,
    syncUuid: row.sync_uuid,
    server: row.server_json ? (JSON.parse(row.server_json) as Record<string, unknown>) : null,
    createdAt: row.created_at,
  }));
}

export async function retryFailedOutbox(scopeKey: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE outbox_v2 SET status = 'pending', last_error = NULL, updated_at = ?
     WHERE scope_key = ? AND status = 'failed'`,
    new Date().toISOString(),
    scopeKey,
  );
  await db.runAsync(
    `UPDATE product_media_outbox SET status = 'pending', last_error = NULL, updated_at = ?
     WHERE scope_key = ? AND status = 'failed'`,
    new Date().toISOString(),
    scopeKey,
  );
  await db.runAsync(
    `UPDATE category_image_outbox SET status = 'pending', last_error = NULL, updated_at = ?
     WHERE scope_key = ? AND status = 'failed'`,
    new Date().toISOString(),
    scopeKey,
  );
}

export async function saveMeta(scopeKey: string, key: string, value: unknown): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO app_meta (scope_key, meta_key, value_json, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (scope_key, meta_key) DO UPDATE SET
      value_json = excluded.value_json, updated_at = excluded.updated_at`,
    scopeKey,
    key,
    JSON.stringify(value),
    new Date().toISOString(),
  );
}

export async function loadMeta<T>(scopeKey: string, key: string): Promise<T | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value_json: string }>(
    'SELECT value_json FROM app_meta WHERE scope_key = ? AND meta_key = ?',
    scopeKey,
    key,
  );
  return row ? (JSON.parse(row.value_json) as T) : null;
}
