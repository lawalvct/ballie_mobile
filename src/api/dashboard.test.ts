import { apiClient } from '@/api/client';
import { fetchDashboard, type DashboardDailyRevenue } from '@/api/dashboard';

jest.mock('@/api/client', () => ({
  apiClient: { get: jest.fn() },
  tenantApiPath: (tenantSlug: string, path: string) => `/tenant/${tenantSlug}/${path}`,
}));

const summary = {
  total_revenue: 40_000,
  monthly_revenue: 12_000,
  revenue_growth: 8,
  monthly_expenses: 4_000,
  monthly_purchase: 3_000,
  net_profit: 8_000,
  total_sales_count: 4,
  total_customers: 7,
  total_products: 9,
};

const balances = { cash_balance: 5_000, receivables: 1_000, payables: 400 };

function envelope<T>(data: T) {
  return { data: { success: true, message: 'OK', data } };
}

describe('dashboard API', () => {
  const get = apiClient.get as jest.Mock;

  beforeEach(() => {
    get.mockReset();
  });

  it('includes daily revenue in the dashboard snapshot', async () => {
    const dailyRevenue: DashboardDailyRevenue[] = [
      { date: 'Aug 28', date_iso: '2026-08-28', amount: 12_000 },
    ];
    get.mockImplementation((path: string) => {
      if (path.endsWith('/summary')) return Promise.resolve(envelope(summary));
      if (path.endsWith('/balances')) return Promise.resolve(envelope(balances));
      if (path.includes('/recent-transactions')) {
        return Promise.resolve(envelope({ transactions: [] }));
      }
      if (path.includes('/daily-revenue')) {
        return Promise.resolve(envelope({ daily_revenue: dailyRevenue }));
      }
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });

    const result = await fetchDashboard('acme');

    expect(result.dailyRevenue).toEqual(dailyRevenue);
    expect(get).toHaveBeenCalledWith('/tenant/acme/dashboard/daily-revenue?days=31');
  });

  it('keeps the rest of the dashboard usable when daily revenue is unavailable', async () => {
    get.mockImplementation((path: string) => {
      if (path.endsWith('/summary')) return Promise.resolve(envelope(summary));
      if (path.endsWith('/balances')) return Promise.resolve(envelope(balances));
      if (path.includes('/recent-transactions')) {
        return Promise.resolve(envelope({ transactions: [] }));
      }
      if (path.includes('/daily-revenue')) return Promise.reject(new Error('Not deployed'));
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });

    await expect(fetchDashboard('acme')).resolves.toMatchObject({
      summary,
      balances,
      transactions: [],
      dailyRevenue: undefined,
    });
  });
});
