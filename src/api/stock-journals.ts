import { apiClient, tenantApiPath } from '@/api/client';
import type { ApiEnvelope } from '@/types/api';

export type StockJournalApiPayload = {
  journal_date: string;
  entry_type: 'adjustment' | 'transfer' | 'consumption' | 'production';
  reference_number: string | null;
  narration: string | null;
  from_stock_location_id: number | null;
  to_stock_location_id: number | null;
  production_batch_number: string | null;
  work_order_number: string | null;
  production_shift: string | null;
  machine_name: string | null;
  production_started_at: string | null;
  production_ended_at: string | null;
  production_notes: string | null;
  action: 'save' | 'save_and_post';
  items: {
    product_id: number;
    movement_type: 'in' | 'out';
    quantity: number;
    rate: number;
    batch_number: string | null;
    expiry_date: string | null;
    remarks: string | null;
  }[];
};

type StockJournalResult = { entry: Record<string, unknown> };

export async function updateStockJournal(
  tenantSlug: string,
  journalId: number,
  payload: StockJournalApiPayload,
): Promise<{ message: string; entry: Record<string, unknown> }> {
  const response = await apiClient.put<ApiEnvelope<StockJournalResult>>(
    tenantApiPath(tenantSlug, `inventory/stock-journal/${journalId}`),
    payload,
  );
  return { message: response.data.message, entry: response.data.data.entry };
}

export async function postStockJournal(
  tenantSlug: string,
  journalId: number,
): Promise<{ message: string; entry: Record<string, unknown> }> {
  const response = await apiClient.post<ApiEnvelope<StockJournalResult>>(
    tenantApiPath(tenantSlug, `inventory/stock-journal/${journalId}/post`),
  );
  return { message: response.data.message, entry: response.data.data.entry };
}
