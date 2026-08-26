import { getDatabase } from '@/database';
import { listRecords, type LocalRecord } from '@/database/repository';

export type InvoiceReferenceCatalog = {
  voucherTypes: LocalRecord[];
  customers: LocalRecord[];
  vendors: LocalRecord[];
  products: LocalRecord[];
  ledgerAccounts: LocalRecord[];
  taxRates: LocalRecord[];
};

const INVOICE_REFERENCE_TABLES = [
  'voucher_types',
  'ledger_accounts',
  'tax_rates',
  'customers',
  'vendors',
  'products',
] as const;

/** Reads the complete local reference set used by the invoice editor. */
export async function loadInvoiceReferenceCatalog(
  scopeKey: string,
): Promise<InvoiceReferenceCatalog> {
  const [voucherTypes, customers, vendors, products, ledgerAccounts, taxRates] = await Promise.all([
    listRecords(scopeKey, 'voucher_types', '', 500),
    listRecords(scopeKey, 'customers', '', 5000),
    listRecords(scopeKey, 'vendors', '', 5000),
    listRecords(scopeKey, 'products', '', 5000),
    listRecords(scopeKey, 'ledger_accounts', '', 3000),
    listRecords(scopeKey, 'tax_rates', '', 500),
  ]);

  return {
    voucherTypes,
    customers,
    vendors,
    products,
    ledgerAccounts: ledgerAccounts.filter((item) => item.data.is_active !== false),
    taxRates: taxRates.filter((item) => item.data.is_active !== false),
  };
}

/**
 * Forces the next sync to pull invoice reference tables from the beginning.
 * Local rows remain available while the refresh runs and are safely upserted.
 */
export async function resetInvoiceReferencePullState(scopeKey: string): Promise<void> {
  await resetReferencePullState(scopeKey, INVOICE_REFERENCE_TABLES);
}

/** Forces only the tax-code catalog to be downloaded again. */
export async function resetInvoiceTaxRatePullState(scopeKey: string): Promise<void> {
  await resetReferencePullState(scopeKey, ['tax_rates']);
}

async function resetReferencePullState(
  scopeKey: string,
  tables: readonly string[],
): Promise<void> {
  const db = await getDatabase();
  const placeholders = tables.map(() => '?').join(', ');
  await db.runAsync(
    `DELETE FROM sync_state_v2
     WHERE scope_key = ? AND table_name IN (${placeholders})`,
    scopeKey,
    ...tables,
  );
}
