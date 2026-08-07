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
  entries: VoucherEntryPayload[];
};

export async function fetchVoucherCreateData(tenantSlug: string): Promise<VoucherCreateData> {
  const response = await apiClient.get<ApiEnvelope<VoucherCreateData>>(
    tenantApiPath(tenantSlug, 'accounting/vouchers/create'),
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
