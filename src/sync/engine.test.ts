import NetInfo from '@react-native-community/netinfo';

import { getDatabase } from '@/database';
import { loadMeta, saveMeta } from '@/database/repository';
import { getCachedSession } from '@/storage/session-vault';
import { runFullSync } from '@/sync/engine';
import { getBootstrap, getCompanyLogoUrl, getDeviceUuid, pullTable, pushMutations } from '@/sync/service';
import type { BootstrapData, PullData } from '@/sync/types';

jest.mock('@react-native-community/netinfo', () => ({ fetch: jest.fn() }));
jest.mock('@/config/env', () => ({ env: { apiUrl: 'https://example.invalid/api/v1' } }));
jest.mock('@/database', () => ({ getDatabase: jest.fn() }));
jest.mock('@/database/repository', () => ({ loadMeta: jest.fn(), saveMeta: jest.fn() }));
jest.mock('@/storage/session-vault', () => ({ getCachedSession: jest.fn() }));
jest.mock('@/storage/company-logo-cache', () => ({ cacheCompanyLogoForOffline: jest.fn().mockResolvedValue(null) }));
jest.mock('@/sync/category-media', () => ({ processCategoryImageOutbox: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/sync/product-media', () => ({ processProductMediaOutbox: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/sync/service', () => ({
  getBootstrap: jest.fn(),
  getCompanyLogoUrl: jest.fn(),
  getDeviceUuid: jest.fn(),
  pullTable: jest.fn(),
  pushMutations: jest.fn(),
  registerDevice: jest.fn(),
}));

const scopeKey = '7:12';
const db = {
  runAsync: jest.fn(),
  getFirstAsync: jest.fn(),
  getAllAsync: jest.fn(),
  withTransactionAsync: jest.fn(),
};

function bootstrap(schemaVersion: number): BootstrapData {
  return {
    tenant: {
      id: 12, slug: 'demo', name: 'Demo', is_active: true,
      enabled_modules: ['accounting'], module_features: {},
      subscription: { status: 'active', can_access: true },
    },
    user: { id: 7, name: 'Owner', email: 'owner@example.test' },
    permissions: ['mobile.sync.read.invoices'],
    sync: {
      schema_version: schemaVersion, server_time: '2026-10-20T12:00:00Z',
      pullable_tables: ['vouchers'], pushable_tables: ['vouchers'],
    },
  };
}

describe('sync schema compatibility', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(NetInfo.fetch).mockResolvedValue({
      isConnected: true, isInternetReachable: true,
    } as Awaited<ReturnType<typeof NetInfo.fetch>>);
    jest.mocked(getCachedSession).mockReturnValue({
      token: 'test-token', tokenType: 'Bearer',
      user: { id: 7, name: 'Owner', email: 'owner@example.test' },
      tenant: { id: 12, slug: 'demo', name: 'Demo' },
    });
    jest.mocked(getDatabase).mockResolvedValue(db as unknown as Awaited<ReturnType<typeof getDatabase>>);
    db.runAsync.mockResolvedValue({ changes: 1 });
    db.getFirstAsync.mockResolvedValue(null);
    db.getAllAsync.mockResolvedValue([]);
    db.withTransactionAsync.mockImplementation(async (task: () => Promise<void>) => task());
    jest.mocked(loadMeta).mockResolvedValue(null);
    jest.mocked(saveMeta).mockResolvedValue(undefined);
    jest.mocked(getDeviceUuid).mockResolvedValue('device-uuid');
    jest.mocked(getCompanyLogoUrl).mockResolvedValue(null);
    jest.mocked(getBootstrap).mockResolvedValue(bootstrap(9));
    jest.mocked(pullTable).mockResolvedValue({
      server_time: '2026-10-20T12:00:00Z',
      tables: {
        vouchers: {
          records: [], deletions: [], has_more: false,
          has_more_records: false, has_more_deletions: false,
          next_cursor: null, next_deletion_cursor: null,
        },
      },
    });
  });

  it.each([8, 9])('accepts supported server schema %s without resetting matching cursors', async (version) => {
    const current = bootstrap(version);
    jest.mocked(getBootstrap).mockResolvedValue(current);
    jest.mocked(loadMeta).mockResolvedValue(current);

    await expect(runFullSync()).resolves.toEqual(current);

    expect(saveMeta).toHaveBeenCalledWith(scopeKey, 'bootstrap', current);
    expect(pullTable).toHaveBeenCalled();
    expect(db.runAsync).not.toHaveBeenCalledWith('DELETE FROM sync_state_v2 WHERE scope_key = ?', scopeKey);
  });

  it('refreshes schema 8 cursors for schema 9 without deleting offline drafts or pending mutations', async () => {
    jest.mocked(loadMeta).mockResolvedValue(bootstrap(8));

    await expect(runFullSync()).resolves.toMatchObject({ sync: { schema_version: 9 } });

    expect(db.runAsync).toHaveBeenCalledWith('DELETE FROM sync_state_v2 WHERE scope_key = ?', scopeKey);
    const deletes = db.runAsync.mock.calls.filter(([sql]) => /^\s*DELETE\b/.test(sql));
    expect(deletes).toEqual([
      ['DELETE FROM sync_state_v2 WHERE scope_key = ?', scopeKey],
      ['DELETE FROM outbox_v2 WHERE scope_key = ? AND status = ? AND updated_at < ?', scopeKey, 'sent', expect.any(String)],
      ['DELETE FROM sync_conflicts_v2 WHERE scope_key = ? AND resolved_at IS NOT NULL AND resolved_at < ?', scopeKey, expect.any(String)],
    ]);
  });

  it('retries an existing queued invoice using its original mutation identity after the schema upgrade', async () => {
    jest.mocked(loadMeta).mockResolvedValue(bootstrap(8));
    const data = { voucher_type_code: 'SV', voucher_date: '2026-10-20', items: [{ description: 'Consultancy', quantity: 1, rate: 100 }] };
    db.getAllAsync.mockResolvedValueOnce([{
      client_mutation_id: 'queued-invoice-1', table_name: 'vouchers', action: 'create',
      sync_uuid: 'invoice-uuid', data_json: JSON.stringify(data), base_server_version: null,
    }]);
    jest.mocked(pushMutations).mockResolvedValue({
      applied_count: 1, conflict_count: 0, failed_count: 0,
      results: [{
        client_mutation_id: 'queued-invoice-1', table: 'vouchers', sync_uuid: 'invoice-uuid',
        status: 'applied', server_response: { server_id: 81, server_version: 1, official_voucher_number: 'SV-81' },
      }],
    });

    await runFullSync();

    expect(pushMutations).toHaveBeenCalledWith('demo', 'device-uuid', [{
      client_mutation_id: 'queued-invoice-1', table: 'vouchers', action: 'create',
      sync_uuid: 'invoice-uuid', data, base_server_version: null,
    }]);
    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE outbox_v2 SET status = ?'),
      'sent', null, expect.any(String), 'queued-invoice-1', scopeKey,
    );
  });

  it('keeps schema 9 original and base currency amounts intact when pulling an invoice', async () => {
    const record = {
      id: 81, sync_uuid: 'invoice-uuid', server_version: 1,
      base_currency_code: 'NGN', transaction_currency_code: 'USD',
      exchange_rate: '1500', transaction_total_amount: '100', base_total_amount: '150000', total_amount: '150000',
    };
    const response = await jest.mocked(pullTable).getMockImplementation()!({} as Parameters<typeof pullTable>[0]);
    const pulled = response as PullData;
    pulled.tables.vouchers.records = [record];
    jest.mocked(pullTable).mockResolvedValue(pulled);

    await runFullSync();

    const insert = db.runAsync.mock.calls.find(([sql]) => sql.includes('INSERT INTO sync_records_v2'));
    expect(insert).toBeDefined();
    expect(JSON.parse(insert![6])).toMatchObject(record);
  });

  it('still blocks a newer unsupported schema before changing cursors or submitting queued work', async () => {
    jest.mocked(loadMeta).mockResolvedValue(bootstrap(9));
    jest.mocked(getBootstrap).mockResolvedValue(bootstrap(10));

    await expect(runFullSync()).rejects.toThrow('Please update the app before syncing.');

    expect(saveMeta).not.toHaveBeenCalled();
    expect(pushMutations).not.toHaveBeenCalled();
    expect(pullTable).not.toHaveBeenCalled();
    expect(db.runAsync).not.toHaveBeenCalled();
  });
});
