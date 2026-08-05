import * as Network from 'expo-network';

import { getDatabase } from '@/database';
import { getCachedSession } from '@/storage/session-vault';
import { getBootstrap, getDeviceUuid, pullTable, pushMutations, registerDevice } from '@/sync/service';
import type { SyncMutation } from '@/sync/types';

type OutboxRow = {
  client_mutation_id: string; table_name: string; action: SyncMutation['action'];
  sync_uuid: string; data_json: string; base_server_version: number | null;
};

let activeSync: Promise<void> | null = null;

export function runFullSync(): Promise<void> {
  activeSync ??= performSync().finally(() => { activeSync = null; });
  return activeSync;
}

async function performSync(): Promise<void> {
  const network = await Network.getNetworkStateAsync();
  if (!network.isConnected || network.isInternetReachable === false) throw new Error('Offline');

  const session = getCachedSession();
  if (!session) return;
  const { slug: tenantSlug } = session.tenant;
  const deviceUuid = await getDeviceUuid();
  const db = await getDatabase();

  await registerDevice(tenantSlug, deviceUuid);
  const bootstrap = await getBootstrap(tenantSlug);
  await pushOutbox(tenantSlug, deviceUuid);

  for (const table of bootstrap.sync.pullable_tables) {
    let state = await db.getFirstAsync<{ last_pulled_at: string | null }>(
      'SELECT last_pulled_at FROM sync_state WHERE tenant_slug = ? AND table_name = ?',
      tenantSlug, table,
    );
    let cursor = state?.last_pulled_at ?? null;

    for (let page = 0; page < 50; page += 1) {
      const pulled = await pullTable({ tenantSlug, deviceUuid, table, lastPulledAt: cursor });
      const result = pulled.tables[table];
      if (!result) break;

      const nextCursor = result.has_more ? result.next_cursor : pulled.server_time;
      await db.withTransactionAsync(async () => {
        for (const record of result.records) {
          const syncUuid = typeof record.sync_uuid === 'string' ? record.sync_uuid : null;
          if (!syncUuid) continue;
          await db.runAsync(
            `INSERT INTO sync_records
              (tenant_slug, table_name, sync_uuid, server_id, server_version, payload_json, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (tenant_slug, table_name, sync_uuid) DO UPDATE SET
              server_id = excluded.server_id, server_version = excluded.server_version,
              payload_json = excluded.payload_json, updated_at = excluded.updated_at`,
            tenantSlug, table, syncUuid, record.id == null ? null : String(record.id),
            typeof record.server_version === 'number' ? record.server_version : null,
            JSON.stringify(record), typeof record.updated_at === 'string' ? record.updated_at : null,
          );
        }
        for (const deletion of result.deletions) {
          await db.runAsync(
            'DELETE FROM sync_records WHERE tenant_slug = ? AND table_name = ? AND sync_uuid = ?',
            tenantSlug, table, deletion.sync_uuid,
          );
        }
        if (nextCursor) {
          await db.runAsync(
            `INSERT INTO sync_state (tenant_slug, table_name, last_pulled_at) VALUES (?, ?, ?)
             ON CONFLICT (tenant_slug, table_name) DO UPDATE SET last_pulled_at = excluded.last_pulled_at`,
            tenantSlug, table, nextCursor,
          );
        }
      });

      if (!result.has_more || !nextCursor) break;
      cursor = nextCursor;
    }
  }
}

async function pushOutbox(tenantSlug: string, deviceUuid: string): Promise<void> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<OutboxRow>(
    `SELECT client_mutation_id, table_name, action, sync_uuid, data_json, base_server_version
     FROM outbox WHERE tenant_slug = ? AND status IN ('pending', 'failed')
     ORDER BY created_at LIMIT 100`, tenantSlug,
  );
  if (rows.length === 0) return;

  const mutations: SyncMutation[] = rows.map((row) => ({
    client_mutation_id: row.client_mutation_id,
    table: row.table_name,
    action: row.action,
    sync_uuid: row.sync_uuid,
    data: JSON.parse(row.data_json) as Record<string, unknown>,
    base_server_version: row.base_server_version,
  }));
  const pushed = await pushMutations(tenantSlug, deviceUuid, mutations);

  await db.withTransactionAsync(async () => {
    for (const result of pushed.results) {
      const successful = result.status === 'applied' || result.status === 'skipped';
      await db.runAsync(
        `UPDATE outbox SET status = ?, attempts = attempts + 1, last_error = ?, updated_at = ?
         WHERE client_mutation_id = ?`,
        successful ? 'sent' : result.status, successful ? null : result.message ?? result.code ?? 'Sync failed',
        new Date().toISOString(), result.client_mutation_id,
      );
      if (result.status === 'conflict') {
        await db.runAsync(
          `INSERT INTO sync_conflicts
            (tenant_slug, server_conflict_id, client_mutation_id, table_name, sync_uuid, server_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          tenantSlug, result.server_response?.conflict_id ?? null, result.client_mutation_id,
          result.table, result.sync_uuid, JSON.stringify(result.server_response?.server ?? null),
          new Date().toISOString(),
        );
      }
    }
  });
}
