export type PayrollPeriodSummary = {
  id: number;
  name: string;
  status: string;
  payDate: string | null;
  employees: number;
  gross: number;
  net: number;
};

export type PayrollOverview = {
  employees: {
    total: number;
    active: number;
  };
  year: number;
  totals: {
    periods: number;
    gross: number;
    deductions: number;
    net: number;
    tax: number;
  };
  periods: PayrollPeriodSummary[];
  cachedAt: string;
  partial: boolean;
};

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};
}

function finiteNumber(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : 0;
}

function integer(value: unknown): number {
  return Math.max(0, Math.trunc(finiteNumber(value)));
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function nullableText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function payrollEmployeeTotal(response: unknown): number {
  const body = record(response);
  const data = record(body.data);
  return integer(data.total);
}

export function payrollReportData(response: unknown): {
  year: number;
  totals: PayrollOverview['totals'];
  periods: PayrollPeriodSummary[];
} {
  const body = record(response);
  const data = record(body.data);
  const filters = record(data.filters);
  const summary = record(data.summary);
  const rawPeriods = Array.isArray(data.periods) ? data.periods : [];

  return {
    year: integer(filters.year) || new Date().getFullYear(),
    totals: {
      periods: integer(summary.total_periods),
      gross: finiteNumber(summary.total_gross),
      deductions: finiteNumber(summary.total_deductions),
      net: finiteNumber(summary.total_net),
      tax: finiteNumber(summary.total_tax),
    },
    periods: rawPeriods.map((value) => {
      const period = record(value);
      return {
        id: integer(period.id),
        name: text(period.name, 'Payroll period'),
        status: text(period.status, 'draft').toLowerCase(),
        payDate: nullableText(period.pay_date),
        employees: integer(period.employees),
        gross: finiteNumber(period.gross),
        net: finiteNumber(period.net),
      };
    }),
  };
}

export function emptyPayrollReport(year = new Date().getFullYear()) {
  return {
    year,
    totals: { periods: 0, gross: 0, deductions: 0, net: 0, tax: 0 },
    periods: [] as PayrollPeriodSummary[],
  };
}
