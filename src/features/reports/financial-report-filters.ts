import type { ReportRequestParams } from '@/api/reports';

export type FinancialReportDateMode = 'range' | 'as-of';

export type FinancialReportDateSelection = {
  fromDate: string;
  toDate: string;
  asOfDate: string;
};

const BALANCE_SHEET_KEY = 'reports.financial.balance_sheet';

function localDate(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function financialReportDateMode(reportKey: string): FinancialReportDateMode {
  return reportKey === BALANCE_SHEET_KEY ? 'as-of' : 'range';
}

export function defaultFinancialReportDates(now = new Date()): FinancialReportDateSelection {
  return {
    fromDate: localDate(new Date(now.getFullYear(), now.getMonth(), 1)),
    toDate: localDate(now),
    asOfDate: localDate(now),
  };
}

export function validateFinancialReportDates(
  reportKey: string,
  selection: FinancialReportDateSelection,
): string | null {
  if (financialReportDateMode(reportKey) === 'as-of') {
    return validDate(selection.asOfDate) ? null : 'Choose a valid As of date.';
  }

  if (!validDate(selection.fromDate) || !validDate(selection.toDate)) {
    return 'Choose valid From and To dates.';
  }
  if (selection.fromDate > selection.toDate) {
    return 'The From date cannot be after the To date.';
  }
  return null;
}

export function financialReportQuery(
  reportKey: string,
  selection: FinancialReportDateSelection,
): ReportRequestParams {
  if (financialReportDateMode(reportKey) === 'as-of') {
    return { as_of_date: selection.asOfDate };
  }
  return { from_date: selection.fromDate, to_date: selection.toDate };
}

export function financialReportSnapshotKey(reportKey: string, params: ReportRequestParams): string {
  const suffix = Object.entries(params)
    .filter(([, value]) => value != null && value !== '')
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, value]) => `${name}-${String(value)}`)
    .join('.');
  return `report.${reportKey}${suffix ? `.${suffix}` : ''}`;
}

export function financialReportPdfFileName(
  reportKey: string,
  selection: FinancialReportDateSelection,
): string {
  if (financialReportDateMode(reportKey) === 'as-of') {
    return `statement-of-financial-position-${selection.asOfDate}.pdf`;
  }

  const stem =
    reportKey === 'reports.financial.profit_loss'
      ? 'statement-of-profit-or-loss'
      : reportKey === 'reports.financial.cash_flow'
        ? 'statement-of-cash-flows'
        : 'trial-balance';
  return `${stem}-${selection.fromDate}-to-${selection.toDate}.pdf`;
}
