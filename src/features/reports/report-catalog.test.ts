import type { ReportManifestEntry } from '@/api/reports';
import { selectReportsForModule } from '@/features/reports/report-catalog';

function report(key: string, module: string | null): ReportManifestEntry {
  return {
    key,
    method: 'GET',
    path: key,
    absolute_path: key,
    module,
    description: key,
    ttl_minutes: 60,
    max_age_minutes: 180,
    permission: 'reports.view',
  };
}

describe('report catalog', () => {
  const reports = [
    report('reports.sales.summary', 'sales'),
    report('reports.financial.trial_balance', 'financial'),
    report('reports.financial.profit_loss', 'financial'),
    report('reports.inventory.stock_summary', 'inventory'),
    report('reports.inventory.bin_card', 'inventory'),
    report('reports.inventory.stock_movement', 'inventory'),
    report('reports.inventory.low_stock', 'inventory'),
    report('reports.inventory.stock_valuation', 'inventory'),
    report('reports.financial.cash_flow', 'financial'),
    report('reports.financial.balance_sheet', 'financial'),
  ];

  it('shows only financial reports from the accounting entry point', () => {
    expect(selectReportsForModule(reports, 'financial').map(({ key }) => key)).toEqual([
      'reports.financial.profit_loss',
      'reports.financial.balance_sheet',
      'reports.financial.cash_flow',
      'reports.financial.trial_balance',
    ]);
  });

  it('keeps the complete manifest for the general reports entry point', () => {
    expect(selectReportsForModule(reports)).toBe(reports);
  });

  it('orders the complete inventory reporting workflow consistently', () => {
    expect(selectReportsForModule(reports, 'inventory').map(({ key }) => key)).toEqual([
      'reports.inventory.stock_summary',
      'reports.inventory.low_stock',
      'reports.inventory.stock_valuation',
      'reports.inventory.stock_movement',
      'reports.inventory.bin_card',
    ]);
  });
});
