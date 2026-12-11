import NetInfo from '@react-native-community/netinfo';

import { env } from '@/config/env';
import { getDatabase } from '@/database';
import { loadMeta, saveMeta } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { cacheCompanyLogoForOffline } from '@/storage/company-logo-cache';
import { getCachedSession } from '@/storage/session-vault';
import { mergePulledRecord, mergePushAcknowledgement, pushError, searchTextFor } from '@/sync/reconciliation';
import { processCategoryImageOutbox } from '@/sync/category-media';
import { processProductMediaOutbox } from '@/sync/product-media';
import { getBootstrap, getCompanyLogoUrl, getDeviceUuid, pullTable, pushMutations, registerDevice } from '@/sync/service';
import { createSyncCoordinator } from '@/sync/sync-coordinator';
import type { BootstrapData, SyncMutation } from '@/sync/types';

type OutboxRow = {
  client_mutation_id: string;
  table_name: string;
  action: SyncMutation['action'];
  sync_uuid: string;
  data_json: string;
  base_server_version: number | null;
};

// Schema 9 adds document currency snapshots and money-account currency metadata.
// The cursor reset below refreshes existing records without removing offline work.
const SUPPORTED_SYNC_SCHEMA_VERSION = 9;
const coordinatedSync = createSyncCoordinator(performSync);

export function runFullSync(): Promise<BootstrapData | null> {
  return coordinatedSync();
}

async function performSync(): Promise<BootstrapData | null> {
  const network = await NetInfo.fetch();
  if (!network.isConnected || network.isInternetReachable === false) throw new Error('Offline');

  const session = getCachedSession();
  if (!session) return null;

  const scopeKey = sessionScopeKey(session);
  const { slug: tenantSlug } = session.tenant;
  const deviceUuid = await getDeviceUuid(scopeKey);
  const db = await getDatabase();

  await registerDevice(tenantSlug, deviceUuid, scopeKey);
  const cachedBootstrap = await loadMeta<BootstrapData>(scopeKey, 'bootstrap');
  const bootstrap = await getBootstrap(tenantSlug);
  // Older API deployments did not include the logo in bootstrap. Fetch the
  // dedicated branding payload as a compatibility fallback for tenant owners.
  const companyLogoUrl = await getCompanyLogoUrl(tenantSlug).catch((error: unknown) => {
    if (__DEV__) console.warn('[Company logo] branding refresh failed during sync', error);
    return undefined;
  });
  if (companyLogoUrl !== undefined) bootstrap.tenant.logo_url = companyLogoUrl;
  if (__DEV__) console.log('[Company logo] sync source', {
    bootstrapLogoUrl: bootstrap.tenant.logo_url ?? null,
    brandingLogoUrl: companyLogoUrl,
  });
  if (bootstrap.sync.schema_version > SUPPORTED_SYNC_SCHEMA_VERSION) {
    throw new Error('This Ballie Mobile version is no longer compatible with the server. Please update the app before syncing.');
  }
  if (cachedBootstrap && cachedBootstrap.sync.schema_version !== bootstrap.sync.schema_version) {
    // A sync-contract change can add fields to an otherwise unchanged server
    // record. Resetting cursors forces a full, non-destructive refresh while
    // the previous device cache remains available until each table is replaced.
    await db.runAsync('DELETE FROM sync_state_v2 WHERE scope_key = ?', scopeKey);
  }
  await saveMeta(scopeKey, 'bootstrap', bootstrap);
  await cacheCompanyLogoForOffline({
    scopeKey,
    logoUri: bootstrap.tenant.logo_url,
    apiUrl: env.apiUrl,
  }).catch(() => null);
  await pushOutbox(scopeKey, tenantSlug, deviceUuid);
  await processProductMediaOutbox(scopeKey, tenantSlug);
  await processCategoryImageOutbox(scopeKey, tenantSlug);

  for (const table of bootstrap.sync.pullable_tables) {
    const state = await db.getFirstAsync<{
      record_cursor: string | null;
      deletion_cursor: string | null;
      last_pulled_at: string | null;
    }>(
      `SELECT record_cursor, deletion_cursor, last_pulled_at
       FROM sync_state_v2 WHERE scope_key = ? AND table_name = ?`,
      scopeKey, table,
    );
    let recordCursor = state?.record_cursor ?? null;
    let deletionCursor = state?.deletion_cursor ?? null;
    const lastPulledAt = state?.last_pulled_at ?? null;

    for (let page = 0; page < 100; page += 1) {
      const pulled = await pullTable({
        tenantSlug,
        deviceUuid,
        table,
        lastPulledAt,
        cursor: recordCursor,
        deletionCursor,
      });
      const result = pulled.tables[table];
      if (!result) break;

      recordCursor = result.next_cursor ?? recordCursor;
      deletionCursor = result.next_deletion_cursor ?? deletionCursor;

      await db.withTransactionAsync(async () => {
        for (const record of result.records) {
          const syncUuid = typeof record.sync_uuid === 'string' ? record.sync_uuid : null;
          if (!syncUuid) continue;
          const existingRow = table === 'vouchers'
            ? await db.getFirstAsync<{ payload_json: string }>(
              `SELECT payload_json FROM sync_records_v2
               WHERE scope_key = ? AND table_name = ? AND sync_uuid = ?`,
              scopeKey, table, syncUuid,
            )
            : null;
          const existing = existingRow
            ? JSON.parse(existingRow.payload_json) as Record<string, unknown>
            : null;
          const reconciledRecord = mergePulledRecord(table, record, existing);
          const searchText = searchTextFor(reconciledRecord);
          await db.runAsync(
            `INSERT INTO sync_records_v2
              (scope_key, table_name, sync_uuid, server_id, server_version, payload_json,
               search_text, sync_status, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'synced', ?)
             ON CONFLICT (scope_key, table_name, sync_uuid) DO UPDATE SET
              server_id = excluded.server_id,
              server_version = excluded.server_version,
              payload_json = CASE
                WHEN sync_records_v2.sync_status IN ('pending', 'failed', 'conflict')
                THEN sync_records_v2.payload_json ELSE excluded.payload_json END,
              search_text = CASE
                WHEN sync_records_v2.sync_status IN ('pending', 'failed', 'conflict')
                THEN sync_records_v2.search_text ELSE excluded.search_text END,
              sync_status = CASE
                WHEN sync_records_v2.sync_status IN ('pending', 'failed', 'conflict')
                THEN sync_records_v2.sync_status ELSE 'synced' END,
              updated_at = excluded.updated_at`,
            scopeKey, table, syncUuid, record.id == null ? null : String(record.id),
            typeof record.server_version === 'number' ? record.server_version : null,
            JSON.stringify(reconciledRecord), searchText,
            typeof record.updated_at === 'string' ? record.updated_at : pulled.server_time,
          );
        }

        for (const deletion of result.deletions) {
          await db.runAsync(
            `DELETE FROM sync_records_v2
             WHERE scope_key = ? AND table_name = ? AND sync_uuid = ? AND sync_status = 'synced'`,
            scopeKey, table, deletion.sync_uuid,
          );
        }

        await db.runAsync(
          `INSERT INTO sync_state_v2
            (scope_key, table_name, record_cursor, deletion_cursor, last_pulled_at, last_successful_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT (scope_key, table_name) DO UPDATE SET
            record_cursor = excluded.record_cursor,
            deletion_cursor = excluded.deletion_cursor,
            last_pulled_at = excluded.last_pulled_at,
            last_successful_at = excluded.last_successful_at`,
          scopeKey, table, recordCursor, deletionCursor, pulled.server_time, new Date().toISOString(),
        );
      });

      if (!result.has_more) break;
    }
  }

  const sentCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const conflictCutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM outbox_v2 WHERE scope_key = ? AND status = ? AND updated_at < ?', scopeKey, 'sent', sentCutoff);
    await db.runAsync('DELETE FROM sync_conflicts_v2 WHERE scope_key = ? AND resolved_at IS NOT NULL AND resolved_at < ?', scopeKey, conflictCutoff);
  });

  return bootstrap;
}

async function pushOutbox(scopeKey: string, tenantSlug: string, deviceUuid: string): Promise<void> {
  const db = await getDatabase();
  for (let batch = 0; batch < 50; batch += 1) {
    const rows = await db.getAllAsync<OutboxRow>(
      `SELECT client_mutation_id, table_name, action, sync_uuid, data_json, base_server_version
       FROM outbox_v2 WHERE scope_key = ? AND status = 'pending'
       ORDER BY created_at LIMIT 100`, scopeKey,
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
        const localStatus = successful ? 'synced' : result.status;
        const error = pushError(result);
        await db.runAsync(
          `UPDATE outbox_v2 SET status = ?, attempts = attempts + 1, last_error = ?, updated_at = ?
           WHERE client_mutation_id = ? AND scope_key = ?`,
          successful ? 'sent' : result.status, error, new Date().toISOString(),
          result.client_mutation_id, scopeKey,
        );
        const localRecord = await db.getFirstAsync<{ payload_json: string }>(
          `SELECT payload_json FROM sync_records_v2
           WHERE scope_key = ? AND table_name = ? AND sync_uuid = ?`,
          scopeKey, result.table, result.sync_uuid,
        );
        const currentPayload = localRecord
          ? JSON.parse(localRecord.payload_json) as Record<string, unknown>
          : {};
        const acknowledgedPayload = successful
          ? mergePushAcknowledgement(result.table, currentPayload, result.server_response)
          : currentPayload;
        await db.runAsync(
          `UPDATE sync_records_v2 SET sync_status = ?,
            server_id = COALESCE(?, server_id), server_version = COALESCE(?, server_version),
            payload_json = ?, search_text = ?
           WHERE scope_key = ? AND table_name = ? AND sync_uuid = ?`,
          localStatus,
          result.server_response?.server_id == null ? null : String(result.server_response.server_id),
          typeof result.server_response?.server_version === 'number'
            ? result.server_response.server_version : null,
          JSON.stringify(acknowledgedPayload), searchTextFor(acknowledgedPayload),
          scopeKey, result.table, result.sync_uuid,
        );
        if (result.status === 'conflict') {
          await db.runAsync(
            `INSERT INTO sync_conflicts_v2
              (scope_key, server_conflict_id, client_mutation_id, table_name, sync_uuid, server_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            scopeKey, result.server_response?.conflict_id ?? null, result.client_mutation_id,
            result.table, result.sync_uuid, JSON.stringify(result.server_response?.server ?? null),
            new Date().toISOString(),
          );
        }
      }
    });

    if (rows.length < 100) return;
  }
}
