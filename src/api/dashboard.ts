import { apiClient, tenantApiPath } from '@/api/client';
import type { ApiEnvelope } from '@/types/api';

export type DashboardSummary = {
  monthly_revenue: number; revenue_growth: number; monthly_expenses: number;
  monthly_purchase: number; net_profit: number; total_sales_count: number;
  total_customers: number; total_products: number;
};
export type DashboardBalances = { cash_balance: number; receivables: number; payables: number };
export type DashboardSnapshot = { summary: DashboardSummary; balances: DashboardBalances; generatedAt: string };

export async function fetchDashboard(tenantSlug: string): Promise<DashboardSnapshot> {
  const [summary, balances] = await Promise.all([
    apiClient.get<ApiEnvelope<DashboardSummary>>(tenantApiPath(tenantSlug, 'dashboard/summary')),
    apiClient.get<ApiEnvelope<DashboardBalances>>(tenantApiPath(tenantSlug, 'dashboard/balances')),
  ]);
  return { summary: summary.data.data, balances: balances.data.data, generatedAt: new Date().toISOString() };
}
