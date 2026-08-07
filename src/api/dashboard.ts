import { apiClient, tenantApiPath } from '@/api/client';
import type { ApiEnvelope } from '@/types/api';

export type DashboardSummary = {
  total_revenue?: number; monthly_revenue: number; revenue_growth: number; monthly_expenses: number;
  monthly_purchase: number; net_profit: number; total_sales_count: number;
  total_customers: number; total_products: number;
};
export type DashboardBalances = { cash_balance: number; receivables: number; payables: number };
export type DashboardTransaction = {
  id: number;
  number: string;
  type: string;
  type_code: string;
  amount: number;
  date: string | null;
  narration: string | null;
};
export type DashboardSnapshot = {
  summary: DashboardSummary;
  balances: DashboardBalances;
  transactions: DashboardTransaction[];
  generatedAt: string;
};

type DashboardIndexData = {
  metrics?: { total_revenue?: number };
};

export async function fetchDashboard(tenantSlug: string): Promise<DashboardSnapshot> {
  const [summary, balances, transactions] = await Promise.all([
    apiClient.get<ApiEnvelope<DashboardSummary>>(tenantApiPath(tenantSlug, 'dashboard/summary')),
    apiClient.get<ApiEnvelope<DashboardBalances>>(tenantApiPath(tenantSlug, 'dashboard/balances')),
    apiClient.get<ApiEnvelope<{ transactions: DashboardTransaction[] }>>(tenantApiPath(tenantSlug, 'dashboard/recent-transactions?limit=5')),
  ]);
  let summaryData = summary.data.data;

  // Older API deployments expose total revenue on the full dashboard only.
  // Keep that compatibility path until every server includes it in /summary.
  if (summaryData.total_revenue == null) {
    try {
      const dashboard = await apiClient.get<ApiEnvelope<DashboardIndexData>>(
        tenantApiPath(tenantSlug, 'dashboard'),
      );
      summaryData = {
        ...summaryData,
        total_revenue: dashboard.data.data.metrics?.total_revenue,
      };
    } catch {
      // Other summary metrics remain useful if the compatibility request fails.
    }
  }

  return {
    summary: summaryData,
    balances: balances.data.data,
    transactions: transactions.data.data.transactions,
    generatedAt: new Date().toISOString(),
  };
}
