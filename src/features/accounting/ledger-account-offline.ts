import type {
  LedgerAccount,
  LedgerAccountDetailData,
  LedgerAccountsData,
  LedgerAccountType,
  LedgerStatementData,
} from '@/api/ledger-accounts';
import { getDatabase } from '@/database';
import { listRecords } from '@/database/repository';
import { toCalendarDate } from '@/utils/calendar-date';

export type CachedLedgerResult<T> = {
  data: T | null;
  ready: boolean;
  lastSyncedAt: string | null;
  missingTables: string[];
};

export type CachedLedgerEntrySnapshot = {
  entry: Record<string, unknown>;
  voucher: Record<string, unknown>;
  voucherType: Record<string, unknown> | null;
};

const accountTables = ['account_groups', 'ledger_accounts'] as const;
const transactionTables = ['voucher_types', 'vouchers', 'voucher_entries'] as const;

function numeric(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function integer(value: unknown): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

function nullableInteger(value: unknown): number | null {
  const parsed = integer(value);
  return parsed || null;
}

function nullableText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text || null;
}

function booleanValue(value: unknown, fallback = false): boolean {
  if (value === undefined || value === null) return fallback;
  if (value === false || value === 0 || value === '0' || value === 'false') return false;
  return true;
}

function accountType(value: unknown): LedgerAccountType {
  if (value === 'liability' || value === 'equity' || value === 'income' || value === 'expense') {
    return value;
  }
  return 'asset';
}

function accountGroup(raw: Record<string, unknown> | undefined) {
  if (!raw) return null;
  return {
    id: integer(raw.id),
    name: String(raw.name ?? 'Account group'),
    code: String(raw.code ?? ''),
    nature: String(raw.nature ?? ''),
  };
}

function baseAccount(raw: Record<string, unknown>): LedgerAccount {
  const type = accountType(raw.account_type);
  return {
    id: integer(raw.id),
    code: String(raw.code ?? ''),
    name: String(raw.name ?? 'Ledger account'),
    account_type: type,
    account_type_label: type.charAt(0).toUpperCase() + type.slice(1),
    account_group_id: integer(raw.account_group_id),
    parent_id: nullableInteger(raw.parent_id),
    opening_balance: numeric(raw.opening_balance),
    opening_balance_date: nullableText(raw.opening_balance_date),
    opening_balance_voucher_id: nullableInteger(raw.opening_balance_voucher_id),
    balance_type: raw.balance_type === 'cr' ? 'cr' : raw.balance_type === 'dr' ? 'dr' : null,
    last_transaction_date: nullableText(raw.last_transaction_date),
    current_balance: numeric(raw.current_balance),
    description: nullableText(raw.description),
    address: nullableText(raw.address),
    phone: nullableText(raw.phone),
    email: nullableText(raw.email),
    is_active: booleanValue(raw.is_active, true),
    is_system_account: booleanValue(raw.is_system_account),
    created_at: nullableText(raw.created_at),
    updated_at: nullableText(raw.updated_at),
  };
}

export function buildCachedLedgerAccountsData(
  rawAccounts: Record<string, unknown>[],
  rawGroups: Record<string, unknown>[],
): LedgerAccountsData {
  const groupsById = new Map(rawGroups.map((group) => [integer(group.id), group]));
  const baseAccounts = rawAccounts.map(baseAccount).filter((account) => account.id > 0);
  const baseById = new Map(baseAccounts.map((account) => [account.id, account]));
  const childCounts = new Map<number, number>();
  for (const account of baseAccounts) {
    if (account.parent_id) {
      childCounts.set(account.parent_id, (childCounts.get(account.parent_id) ?? 0) + 1);
    }
  }

  const accounts = baseAccounts
    .map((account) => {
      const parent = account.parent_id ? baseById.get(account.parent_id) : undefined;
      return {
        ...account,
        account_group: accountGroup(groupsById.get(account.account_group_id)),
        parent: parent ? { id: parent.id, code: parent.code, name: parent.name } : null,
        children_count: childCounts.get(account.id) ?? 0,
      };
    })
    .sort(
      (left, right) =>
        left.code.localeCompare(right.code, undefined, { numeric: true }) ||
        left.name.localeCompare(right.name),
    );

  const byType = (type: LedgerAccountType) =>
    accounts.filter((account) => account.account_type === type).length;

  return {
    ledger_accounts: accounts,
    pagination: {
      current_page: 1,
      per_page: accounts.length,
      total: accounts.length,
      last_page: 1,
      from: accounts.length ? 1 : null,
      to: accounts.length || null,
    },
    statistics: {
      total_accounts: accounts.length,
      active_accounts: accounts.filter((account) => account.is_active).length,
      by_type: {
        assets: byType('asset'),
        liabilities: byType('liability'),
        equity: byType('equity'),
        income: byType('income'),
        expenses: byType('expense'),
      },
    },
  };
}

function voucherDate(snapshot: CachedLedgerEntrySnapshot): string {
  return toCalendarDate(snapshot.voucher.voucher_date);
}

function posted(snapshot: CachedLedgerEntrySnapshot): boolean {
  return String(snapshot.voucher.status ?? '').toLocaleLowerCase() === 'posted';
}

function sortedSnapshots(snapshots: CachedLedgerEntrySnapshot[], direction: 'asc' | 'desc') {
  const multiplier = direction === 'asc' ? 1 : -1;
  return [...snapshots].sort((left, right) => {
    const dateOrder = voucherDate(left).localeCompare(voucherDate(right));
    if (dateOrder !== 0) return dateOrder * multiplier;
    const leftCreated = String(left.entry.created_at ?? '');
    const rightCreated = String(right.entry.created_at ?? '');
    return leftCreated.localeCompare(rightCreated) * multiplier;
  });
}

export function buildCachedLedgerAccountDetailData(
  accountsData: LedgerAccountsData,
  snapshots: CachedLedgerEntrySnapshot[],
  accountId: number,
): LedgerAccountDetailData | null {
  const account = accountsData.ledger_accounts.find((candidate) => candidate.id === accountId);
  if (!account) return null;

  const children = accountsData.ledger_accounts
    .filter((candidate) => candidate.parent_id === accountId)
    .map((child) => ({
      id: child.id,
      code: child.code,
      name: child.name,
      account_type: child.account_type,
      current_balance: child.current_balance,
      is_active: child.is_active,
    }));
  const postedSnapshots = sortedSnapshots(snapshots.filter(posted), 'desc');
  const recentTransactions = postedSnapshots.slice(0, 10).map((snapshot, index) => ({
    id: integer(snapshot.entry.id) || index + 1,
    date: voucherDate(snapshot) || null,
    voucher_number: nullableText(snapshot.voucher.voucher_number),
    voucher_type: nullableText(snapshot.voucherType?.name),
    description:
      nullableText(snapshot.entry.particulars) ?? nullableText(snapshot.voucher.narration),
    debit: numeric(snapshot.entry.debit_amount),
    credit: numeric(snapshot.entry.credit_amount),
    created_at:
      nullableText(snapshot.entry.created_at) ?? nullableText(snapshot.voucher.created_at),
  }));

  return {
    ledger_account: account,
    children,
    recent_transactions: recentTransactions,
    statistics: {
      total_transactions: postedSnapshots.length,
      children_count: children.length,
      can_be_deleted: snapshots.length === 0 && children.length === 0 && !account.is_system_account,
    },
  };
}

export function buildCachedLedgerStatementData(
  accountsData: LedgerAccountsData,
  snapshots: CachedLedgerEntrySnapshot[],
  accountId: number,
  filters: { fromDate?: string; toDate?: string } = {},
): LedgerStatementData | null {
  const account = accountsData.ledger_accounts.find((candidate) => candidate.id === accountId);
  if (!account) return null;

  const fromDate = filters.fromDate || null;
  const toDate = filters.toDate || null;
  const allPosted = sortedSnapshots(snapshots.filter(posted), 'asc');
  let periodOpening = account.opening_balance_voucher_id ? 0 : numeric(account.opening_balance);

  if (fromDate) {
    for (const snapshot of allPosted) {
      const date = voucherDate(snapshot);
      if (date && date < fromDate) {
        periodOpening +=
          numeric(snapshot.entry.debit_amount) - numeric(snapshot.entry.credit_amount);
      }
    }
  }

  const periodSnapshots = allPosted.filter((snapshot) => {
    const date = voucherDate(snapshot);
    if (fromDate && (!date || date < fromDate)) return false;
    if (toDate && (!date || date > toDate)) return false;
    return true;
  });

  let runningBalance = periodOpening;
  let totalDebits = 0;
  let totalCredits = 0;
  const transactions = periodSnapshots.map((snapshot, index) => {
    const debit = numeric(snapshot.entry.debit_amount);
    const credit = numeric(snapshot.entry.credit_amount);
    totalDebits += debit;
    totalCredits += credit;
    runningBalance += debit - credit;

    return {
      id: integer(snapshot.entry.id) || index + 1,
      voucher_id: nullableInteger(snapshot.entry.voucher_id),
      voucher_number: nullableText(snapshot.voucher.voucher_number),
      voucher_type: nullableText(snapshot.voucherType?.name),
      voucher_type_code: nullableText(snapshot.voucherType?.code),
      voucher_date: voucherDate(snapshot) || null,
      particulars:
        nullableText(snapshot.entry.particulars) ??
        nullableText(snapshot.voucher.narration) ??
        'Transaction',
      debit_amount: debit,
      credit_amount: credit,
      running_balance: runningBalance,
    };
  });

  return {
    ledger_account: account,
    filters: {
      from_date: fromDate,
      to_date: toDate,
      voucher_type_id: null,
    },
    transactions,
    summary: {
      period_opening: periodOpening,
      total_debits: totalDebits,
      total_credits: totalCredits,
      net_movement: totalDebits - totalCredits,
      closing_balance: runningBalance,
      current_balance: numeric(account.current_balance),
      transaction_count: transactions.length,
    },
  };
}

async function cacheFreshness(scopeKey: string, tables: readonly string[]) {
  const db = await getDatabase();
  const placeholders = tables.map(() => '?').join(', ');
  const rows = await db.getAllAsync<{ table_name: string; last_successful_at: string | null }>(
    `SELECT table_name, last_successful_at
     FROM sync_state_v2
     WHERE scope_key = ? AND table_name IN (${placeholders})`,
    scopeKey,
    ...tables,
  );
  const syncedByTable = new Map(rows.map((row) => [row.table_name, row.last_successful_at]));
  const missingTables = tables.filter((table) => !syncedByTable.get(table));
  const dates = rows
    .map((row) => row.last_successful_at)
    .filter((value): value is string => Boolean(value))
    .sort();

  return {
    ready: missingTables.length === 0,
    lastSyncedAt: dates[0] ?? null,
    missingTables,
  };
}

async function loadRawAccounts(scopeKey: string) {
  const [accounts, groups] = await Promise.all([
    listRecords(scopeKey, 'ledger_accounts', '', 50_000),
    listRecords(scopeKey, 'account_groups', '', 5_000),
  ]);
  return {
    accountsData: buildCachedLedgerAccountsData(
      accounts.map((record) => record.data),
      groups.map((record) => record.data),
    ),
  };
}

async function loadAccountSnapshots(
  scopeKey: string,
  accountId: number,
): Promise<CachedLedgerEntrySnapshot[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    entry_json: string;
    voucher_json: string;
    voucher_type_json: string | null;
  }>(
    `SELECT
       entries.payload_json AS entry_json,
       vouchers.payload_json AS voucher_json,
       voucher_types.payload_json AS voucher_type_json
     FROM sync_records_v2 AS entries
     INNER JOIN sync_records_v2 AS vouchers
       ON vouchers.scope_key = entries.scope_key
      AND vouchers.table_name = 'vouchers'
      AND vouchers.server_id = CAST(json_extract(entries.payload_json, '$.voucher_id') AS TEXT)
     LEFT JOIN sync_records_v2 AS voucher_types
       ON voucher_types.scope_key = entries.scope_key
      AND voucher_types.table_name = 'voucher_types'
      AND voucher_types.server_id = CAST(json_extract(vouchers.payload_json, '$.voucher_type_id') AS TEXT)
     WHERE entries.scope_key = ?
       AND entries.table_name = 'voucher_entries'
       AND CAST(json_extract(entries.payload_json, '$.ledger_account_id') AS TEXT) = ?`,
    scopeKey,
    String(accountId),
  );

  return rows.map((row) => ({
    entry: JSON.parse(row.entry_json) as Record<string, unknown>,
    voucher: JSON.parse(row.voucher_json) as Record<string, unknown>,
    voucherType: row.voucher_type_json
      ? (JSON.parse(row.voucher_type_json) as Record<string, unknown>)
      : null,
  }));
}

export async function loadCachedLedgerAccounts(
  scopeKey: string,
): Promise<CachedLedgerResult<LedgerAccountsData>> {
  const [{ accountsData }, freshness] = await Promise.all([
    loadRawAccounts(scopeKey),
    cacheFreshness(scopeKey, accountTables),
  ]);
  return { data: accountsData, ...freshness };
}

export async function loadCachedLedgerAccount(
  scopeKey: string,
  accountId: number,
): Promise<CachedLedgerResult<LedgerAccountDetailData>> {
  const [{ accountsData }, snapshots, freshness] = await Promise.all([
    loadRawAccounts(scopeKey),
    loadAccountSnapshots(scopeKey, accountId),
    cacheFreshness(scopeKey, [...accountTables, ...transactionTables]),
  ]);
  return {
    data: buildCachedLedgerAccountDetailData(accountsData, snapshots, accountId),
    ...freshness,
  };
}

export async function loadCachedLedgerStatement(
  scopeKey: string,
  accountId: number,
  filters: { fromDate?: string; toDate?: string } = {},
): Promise<CachedLedgerResult<LedgerStatementData>> {
  const [{ accountsData }, snapshots, freshness] = await Promise.all([
    loadRawAccounts(scopeKey),
    loadAccountSnapshots(scopeKey, accountId),
    cacheFreshness(scopeKey, [...accountTables, ...transactionTables]),
  ]);
  return {
    data: buildCachedLedgerStatementData(accountsData, snapshots, accountId, filters),
    ...freshness,
  };
}
