import { apiClient, tenantApiPath } from '@/api/client';

export type PosSession = {
  id: number;
  sync_uuid: string;
  cash_register_id: number;
  stock_location: { id: number; name: string; code?: string | null } | null;
  cash_register: { id: number; name: string; location?: string | null } | null;
  opening_balance: number;
  opened_at: string;
  total_sales: number;
  total_cash_sales: number;
};
export type PosProductStock = {
  id: number;
  sync_uuid?: string | null;
  current_stock: number;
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

export type PosSaleSummary = {
  id: number;
  sync_uuid?: string | null;
  sale_number: string;
  customer: { id: number; full_name: string } | null;
  user: { id: number; name: string } | null;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  paid_amount: number;
  change_amount: number;
  status: string;
  sale_date: string;
  items_count: number;
  notes?: string | null;
};

export type PosSaleDetail = {
  id: number;
  sale_number: string;
  status: string;
  sale_date: string;
  notes?: string | null;
  customer: { id: number; full_name: string; email?: string | null; phone?: string | null } | null;
  user: { id: number; name: string } | null;
  items: {
    id: number;
    product_id: number | null;
    product_name: string;
    product_sku?: string | null;
    quantity: number;
    unit_price: number;
    discount_amount: number;
    tax_amount: number;
    line_total: number;
  }[];
  payments: {
    id: number;
    payment_method: { id: number; name: string } | null;
    amount: number;
    reference_number?: string | null;
  }[];
  totals: {
    subtotal: number;
    discount: number;
    tax: number;
    total: number;
    paid: number;
    change: number;
  };
};

export type PosSessionCloseSummary = {
  session_id: number;
  opening_balance: number;
  closing_balance: number;
  expected_balance: number;
  difference: number;
  total_sales: number;
  total_cash_sales: number;
  opened_at: string;
  closed_at: string;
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

export async function closePosSession(
  tenantSlug: string,
  closingBalance: number,
  closingNotes?: string,
): Promise<PosSessionCloseSummary> {
  const response = await apiClient.post<{
    success: boolean;
    summary: PosSessionCloseSummary;
  }>(tenantApiPath(tenantSlug, 'pos/session/close'), {
    closing_balance: closingBalance,
    closing_notes: closingNotes?.trim() || null,
  });
  return response.data.summary;
}

export async function fetchRecentPosSales(
  tenantSlug: string,
  sessionId: number,
  limit = 20,
): Promise<PosSaleSummary[]> {
  const response = await apiClient.get<{
    success: boolean;
    data: PosSaleSummary[];
  }>(tenantApiPath(tenantSlug, 'pos/transactions'), {
    params: { session_id: sessionId, per_page: limit },
  });
  return response.data.data;
}

export async function fetchPosSale(tenantSlug: string, saleId: number): Promise<PosSaleDetail> {
  const response = await apiClient.get<{ success: boolean; data: PosSaleDetail }>(
    tenantApiPath(tenantSlug, `pos/transactions/${saleId}`),
  );
  return response.data.data;
}

export async function fetchAllPosProductStock(tenantSlug: string): Promise<PosProductStock[]> {
  const products: PosProductStock[] = [];

  for (let page = 1; page <= 100; page += 1) {
    const response = await apiClient.get<{
      success: boolean;
      data: PosProductStock[];
      meta: { current_page: number; last_page: number };
    }>(tenantApiPath(tenantSlug, 'pos/products'), {
      params: { in_stock: false, page, per_page: 100 },
    });
    products.push(...response.data.data);
    if (page >= response.data.meta.last_page) break;
  }

  return products;
}
