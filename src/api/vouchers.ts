import { apiClient, tenantApiPath } from '@/api/client';
import type { ApiEnvelope } from '@/types/api';

export type VoucherTypeOption = {
  id: number;
  name: string;
  code: string;
  description?: string | null;
};

export type VoucherLedgerAccount = {
  id: number;
  name: string;
  code?: string | null;
  display_name?: string | null;
  account_type?: string | null;
  account_group_name?: string | null;
  current_balance?: number | string | null;
};

export type VoucherCreateData = {
  voucher_types: VoucherTypeOption[];
  ledger_accounts: VoucherLedgerAccount[];
  selected_type?: VoucherTypeOption | null;
  defaults?: { voucher_date?: string; status?: string };
};

export type VoucherListItem = {
  id: number;
  voucher_type_id: number;
  voucher_type_name: string;
  voucher_type_code: string;
  voucher_number: string;
  voucher_date: string;
  narration?: string | null;
  reference_number?: string | null;
  total_amount: number | string;
  status: string;
  created_at?: string | null;
  updated_at?: string | null;
  posted_at?: string | null;
};

export type VoucherDetailEntry = {
  id: number;
  ledger_account_id: number;
  ledger_account_name: string;
  ledger_account_code?: string | null;
  ledger_account_display_name?: string | null;
  account_group_name?: string | null;
  debit_amount: number | string;
  credit_amount: number | string;
  particulars?: string | null;
  document_url?: string | null;
};

export type VoucherDetail = VoucherListItem & {
  entries: VoucherDetailEntry[];
  created_by?: { id?: number | null; name?: string | null } | null;
  updated_by?: { id?: number | null; name?: string | null } | null;
  posted_by?: { id?: number | null; name?: string | null } | null;
  can_be_edited?: boolean;
  can_be_deleted?: boolean;
  can_be_posted?: boolean;
  can_be_unposted?: boolean;
};

export type VoucherListData = {
  vouchers: VoucherListItem[];
  pagination: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    from?: number | null;
    to?: number | null;
  };
  statistics: {
    total_vouchers: number;
    draft_vouchers: number;
    posted_vouchers: number;
    total_amount: number | string;
  };
};

export type VoucherEntryPayload = {
  ledger_account_id: number;
  debit_amount: number;
  credit_amount: number;
  particulars?: string | null;
};

export type CreateVoucherPayload = {
  voucher_type_id: number;
  voucher_date: string;
  reference_number?: string | null;
  narration?: string | null;
  action?: 'save' | 'save_and_post';
  entries: VoucherEntryPayload[];
};

export async function fetchVoucherCreateData(tenantSlug: string): Promise<VoucherCreateData> {
  const response = await apiClient.get<ApiEnvelope<VoucherCreateData>>(
    tenantApiPath(tenantSlug, 'accounting/vouchers/create'),
  );
  return response.data.data;
}

export async function fetchVouchers(tenantSlug: string): Promise<VoucherListData> {
  const response = await apiClient.get<ApiEnvelope<VoucherListData>>(
    tenantApiPath(tenantSlug, 'accounting/vouchers'),
    { params: { per_page: 250 } },
  );
  return response.data.data;
}

export async function fetchVoucher(tenantSlug: string, voucherId: number): Promise<VoucherDetail> {
  const response = await apiClient.get<ApiEnvelope<VoucherDetail>>(
    tenantApiPath(tenantSlug, `accounting/vouchers/${voucherId}`),
  );
  return response.data.data;
}

export async function createVoucher(
  tenantSlug: string,
  payload: CreateVoucherPayload,
): Promise<{ message: string; voucher: Record<string, unknown> }> {
  const response = await apiClient.post<ApiEnvelope<Record<string, unknown>>>(
    tenantApiPath(tenantSlug, 'accounting/vouchers'),
    payload,
  );
  return { message: response.data.message, voucher: response.data.data };
}
