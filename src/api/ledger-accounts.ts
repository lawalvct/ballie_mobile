import { apiClient, tenantApiPath } from '@/api/client';
import type { ApiEnvelope } from '@/types/api';

export type LedgerAccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';

export type LedgerAccountGroup = {
  id: number;
  name: string;
  code: string;
  nature: string;
};

export type LedgerAccount = {
  id: number;
  code: string;
  name: string;
  account_type: LedgerAccountType;
  account_type_label?: string;
  account_group_id: number;
  account_group?: LedgerAccountGroup | null;
  parent_id?: number | null;
  parent?: { id: number; code: string; name: string } | null;
  opening_balance: number | string;
  opening_balance_date?: string | null;
  opening_balance_voucher_id?: number | null;
  balance_type?: 'dr' | 'cr' | null;
  last_transaction_date?: string | null;
  current_balance: number | string;
  description?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  is_active: boolean;
  is_system_account?: boolean;
  children_count?: number;
  created_at?: string | null;
  updated_at?: string | null;
};

export type LedgerAccountsData = {
  ledger_accounts: LedgerAccount[];
  pagination: {
    current_page: number;
    per_page: number;
    total: number;
    last_page: number;
    from?: number | null;
    to?: number | null;
  };
  statistics: {
    total_accounts: number;
    active_accounts: number;
    by_type: {
      assets: number;
      liabilities: number;
      equity: number;
      income: number;
      expenses: number;
    };
  };
};

export type LedgerTransaction = {
  id: number;
  date?: string | null;
  voucher_number?: string | null;
  voucher_type?: string | null;
  description?: string | null;
  debit: number | string;
  credit: number | string;
  created_at?: string | null;
};

export type LedgerAccountDetailData = {
  ledger_account: LedgerAccount;
  children: Pick<
    LedgerAccount,
    'id' | 'code' | 'name' | 'account_type' | 'current_balance' | 'is_active'
  >[];
  recent_transactions: LedgerTransaction[];
  statistics: {
    total_transactions: number;
    children_count: number;
    can_be_deleted: boolean;
  };
};

export type LedgerStatementTransaction = {
  id: number;
  voucher_id?: number | null;
  voucher_number?: string | null;
  voucher_type?: string | null;
  voucher_type_code?: string | null;
  voucher_date?: string | null;
  particulars?: string | null;
  debit_amount: number | string;
  credit_amount: number | string;
  running_balance: number | string;
};

export type LedgerStatementData = {
  ledger_account: LedgerAccount;
  filters: {
    from_date?: string | null;
    to_date?: string | null;
    voucher_type_id?: number | string | null;
  };
  transactions: LedgerStatementTransaction[];
  summary: {
    period_opening: number | string;
    total_debits: number | string;
    total_credits: number | string;
    net_movement: number | string;
    closing_balance: number | string;
    current_balance: number | string;
    transaction_count: number;
  };
};

export type LedgerAccountCreateGroup = LedgerAccountGroup & { display_name?: string };

export type LedgerAccountCreateData = {
  account_groups: {
    nature: string;
    nature_label: string;
    groups: LedgerAccountCreateGroup[];
  }[];
  parent_accounts: {
    id: number;
    name: string;
    code: string;
    account_type: LedgerAccountType;
    display_name: string;
  }[];
  account_types: {
    value: LedgerAccountType;
    label: string;
    description: string;
    balance_type: 'debit' | 'credit';
  }[];
  defaults: {
    is_active: boolean;
    opening_balance: number | string;
    opening_balance_date: string;
  };
};

export type CreateLedgerAccountPayload = {
  code: string;
  name: string;
  account_type: LedgerAccountType;
  account_group_id: number;
  parent_id?: number | null;
  opening_balance?: number;
  opening_balance_date?: string;
  description?: string | null;
  is_active?: boolean;
};

export async function fetchLedgerAccounts(tenantSlug: string): Promise<LedgerAccountsData> {
  const response = await apiClient.get<ApiEnvelope<LedgerAccountsData>>(
    tenantApiPath(tenantSlug, 'accounting/ledger-accounts'),
    { params: { per_page: 500, sort: 'code', direction: 'asc' } },
  );
  return response.data.data;
}

export async function fetchLedgerAccount(
  tenantSlug: string,
  accountId: number,
): Promise<LedgerAccountDetailData> {
  const response = await apiClient.get<ApiEnvelope<LedgerAccountDetailData>>(
    tenantApiPath(tenantSlug, `accounting/ledger-accounts/${accountId}`),
  );
  return response.data.data;
}

export async function fetchLedgerStatement(
  tenantSlug: string,
  accountId: number,
  filters: { fromDate?: string; toDate?: string } = {},
): Promise<LedgerStatementData> {
  const response = await apiClient.get<ApiEnvelope<LedgerStatementData>>(
    tenantApiPath(tenantSlug, `accounting/ledger-accounts/${accountId}/statement`),
    {
      params: {
        from_date: filters.fromDate || undefined,
        to_date: filters.toDate || undefined,
      },
    },
  );
  return response.data.data;
}

export async function fetchLedgerAccountCreateData(
  tenantSlug: string,
): Promise<LedgerAccountCreateData> {
  const response = await apiClient.get<ApiEnvelope<LedgerAccountCreateData>>(
    tenantApiPath(tenantSlug, 'accounting/ledger-accounts/create'),
  );
  return response.data.data;
}

export async function createLedgerAccount(
  tenantSlug: string,
  payload: CreateLedgerAccountPayload,
): Promise<{ message: string; ledgerAccount: LedgerAccount }> {
  const response = await apiClient.post<ApiEnvelope<{ ledger_account: LedgerAccount }>>(
    tenantApiPath(tenantSlug, 'accounting/ledger-accounts'),
    payload,
  );
  return { message: response.data.message, ledgerAccount: response.data.data.ledger_account };
}
