import { getDatabase } from '@/database';
import { listRecords, type LocalRecord } from '@/database/repository';
import {
  loadInvoiceReferenceCatalog,
  resetInvoiceReferencePullState,
  resetInvoiceTaxRatePullState,
} from '@/features/documents/invoice-reference-catalog';

jest.mock('@/database', () => ({ getDatabase: jest.fn() }));
jest.mock('@/database/repository', () => ({ listRecords: jest.fn() }));

const record = (syncUuid: string, data: Record<string, unknown>): LocalRecord => ({
  syncUuid,
  serverId: null,
  serverVersion: 1,
  syncStatus: 'synced',
  data,
  updatedAt: null,
});

describe('invoice reference catalog recovery', () => {
  beforeEach(() => jest.clearAllMocks());

  it('loads every offline reference needed by the invoice editor', async () => {
    const activeAccount = record('account-active', { name: 'Sales', is_active: true });
    const inactiveAccount = record('account-inactive', { name: 'Old account', is_active: false });
    const activeTax = record('tax-active', { name: 'VAT 7.5%', is_active: true });
    const inactiveTax = record('tax-inactive', { name: 'Old VAT', is_active: false });
    const responses = [
      [record('type', { id: 1, code: 'SV' })],
      [record('customer', { first_name: 'Ada' })],
      [record('vendor', { company_name: 'Supplier' })],
      [record('product', { name: 'Carton' })],
      [activeAccount, inactiveAccount],
      [activeTax, inactiveTax],
    ];
    jest.mocked(listRecords).mockImplementation(async () => responses.shift() ?? []);

    const catalog = await loadInvoiceReferenceCatalog('tenant:1:user:2');

    expect(jest.mocked(listRecords).mock.calls.map((call) => call[1])).toEqual([
      'voucher_types',
      'customers',
      'vendors',
      'products',
      'ledger_accounts',
      'tax_rates',
    ]);
    expect(catalog.voucherTypes).toHaveLength(1);
    expect(catalog.ledgerAccounts).toEqual([activeAccount]);
    expect(catalog.taxRates).toEqual([activeTax]);
  });

  it('clears only invoice-reference cursors before a forced refresh', async () => {
    const runAsync = jest.fn().mockResolvedValue({ changes: 5 });
    jest.mocked(getDatabase).mockResolvedValue({ runAsync } as never);

    await resetInvoiceReferencePullState('tenant:1:user:2');

    expect(runAsync).toHaveBeenCalledTimes(1);
    const [sql, scopeKey, ...tables] = runAsync.mock.calls[0];
    expect(sql).toContain('DELETE FROM sync_state_v2');
    expect(scopeKey).toBe('tenant:1:user:2');
    expect(tables).toEqual([
      'voucher_types',
      'ledger_accounts',
      'tax_rates',
      'customers',
      'vendors',
      'products',
    ]);
  });

  it('can force a tax-code-only refresh', async () => {
    const runAsync = jest.fn().mockResolvedValue({ changes: 1 });
    jest.mocked(getDatabase).mockResolvedValue({ runAsync } as never);

    await resetInvoiceTaxRatePullState('tenant:1:user:2');

    const [sql, scopeKey, ...tables] = runAsync.mock.calls[0];
    expect(sql).toContain('DELETE FROM sync_state_v2');
    expect(scopeKey).toBe('tenant:1:user:2');
    expect(tables).toEqual(['tax_rates']);
  });
});
