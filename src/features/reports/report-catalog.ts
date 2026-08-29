import type { ReportManifestEntry } from '@/api/reports';

const FINANCIAL_REPORT_ORDER = [
  'reports.financial.profit_loss',
  'reports.financial.balance_sheet',
  'reports.financial.cash_flow',
  'reports.financial.trial_balance',
] as const;

const financialReportRank = new Map<string, number>(
  FINANCIAL_REPORT_ORDER.map((key, index) => [key, index]),
);

const INVENTORY_REPORT_ORDER = [
  'reports.inventory.stock_summary',
  'reports.inventory.low_stock',
  'reports.inventory.stock_valuation',
  'reports.inventory.stock_movement',
  'reports.inventory.bin_card',
] as const;

const inventoryReportRank = new Map<string, number>(
  INVENTORY_REPORT_ORDER.map((key, index) => [key, index]),
);

export function selectReportsForModule(
  reports: ReportManifestEntry[],
  module?: string,
): ReportManifestEntry[] {
  if (!module) return reports;

  const selected = reports.filter((report) => report.module === module);
  if (module === 'inventory') {
    return [...selected].sort(
      (left, right) =>
        (inventoryReportRank.get(left.key) ?? Number.MAX_SAFE_INTEGER) -
        (inventoryReportRank.get(right.key) ?? Number.MAX_SAFE_INTEGER),
    );
  }
  if (module !== 'financial') return selected;

  return [...selected].sort(
    (left, right) =>
      (financialReportRank.get(left.key) ?? Number.MAX_SAFE_INTEGER) -
      (financialReportRank.get(right.key) ?? Number.MAX_SAFE_INTEGER),
  );
}
