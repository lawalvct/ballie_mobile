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

export function selectReportsForModule(
  reports: ReportManifestEntry[],
  module?: string,
): ReportManifestEntry[] {
  if (!module) return reports;

  const selected = reports.filter((report) => report.module === module);
  if (module !== 'financial') return selected;

  return [...selected].sort(
    (left, right) =>
      (financialReportRank.get(left.key) ?? Number.MAX_SAFE_INTEGER) -
      (financialReportRank.get(right.key) ?? Number.MAX_SAFE_INTEGER),
  );
}
