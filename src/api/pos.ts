import { apiClient, tenantApiPath } from '@/api/client';

export type PosSession = {
  id: number;
  sync_uuid: string;
  cash_register_id: number;
  cash_register: { id: number; name: string; location?: string | null } | null;
  opening_balance: number;
  opened_at: string;
  total_sales: number;
  total_cash_sales: number;
};
export type CashRegister = {
  id: number;
  name: string;
  location?: string | null;
  stock_location?: { id: number; name: string; code?: string | null } | null;
  current_balance: number;
  active_session: {
    id: number;
    user: { id: number; name: string };
    opened_at?: string | null;
  } | null;
};

export async function fetchPosSession(tenantSlug: string): Promise<PosSession | null> {
  const response = await apiClient.get<{
    success: boolean;
    has_active_session: boolean;
    session: PosSession | null;
  }>(tenantApiPath(tenantSlug, 'pos/session'));
  return response.data.session;
}
export async function fetchCashRegisters(tenantSlug: string): Promise<CashRegister[]> {
  const response = await apiClient.get<{ success: boolean; data: CashRegister[] }>(
    tenantApiPath(tenantSlug, 'pos/cash-registers'),
  );
  return response.data.data;
}
export async function openPosSession(
  tenantSlug: string,
  cashRegisterId: number,
  openingBalance: number,
  openingNotes?: string,
): Promise<PosSession> {
  const response = await apiClient.post<{ success: boolean; session: PosSession }>(
    tenantApiPath(tenantSlug, 'pos/session/open'),
    {
      cash_register_id: cashRegisterId,
      opening_balance: openingBalance,
      opening_notes: openingNotes?.trim() || null,
    },
  );
  return response.data.session;
}
