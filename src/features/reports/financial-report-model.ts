export type FinancialValueFormat = 'money' | 'percent' | 'text';
export type FinancialValueTone = 'default' | 'positive' | 'negative' | 'success' | 'warning';

export type FinancialMetric = {
  key: string;
  label: string;
  value: number | string;
  format: FinancialValueFormat;
  tone?: FinancialValueTone;
};

export type FinancialRowAmount = {
  label?: string;
  value: number;
};

export type FinancialRow = {
  key: string;
  title: string;
  subtitle?: string;
  amounts: FinancialRowAmount[];
};

export type FinancialSection = {
  key: string;
  title: string;
  rows: FinancialRow[];
  total?: number;
  totalAmounts?: FinancialRowAmount[];
  totalLabel?: string;
};

export type FinancialReportModel = {
  period?: string;
  metrics: FinancialMetric[];
  sections: FinancialSection[];
};

type UnknownRecord = Record<string, unknown>;

const FINANCIAL_REPORT_KEYS = new Set([
  'reports.financial.profit_loss',
  'reports.financial.balance_sheet',
  'reports.financial.cash_flow',
  'reports.financial.trial_balance',
]);

function record(value: unknown): UnknownRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};
}

function records(value: unknown): UnknownRecord[] {
  return Array.isArray(value) ? value.map(record) : [];
}

function number(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

function rangeLabel(filters: UnknownRecord): string | undefined {
  const from = text(filters.from_date);
  const to = text(filters.to_date);
  if (from && to) return `${from} to ${to}`;
  const asOf = text(filters.as_of_date) || to;
  return asOf ? `As at ${asOf}` : undefined;
}

function accountRows(value: unknown, amountKey: 'amount' | 'balance'): FinancialRow[] {
  return records(value).map((item, index) => ({
    key: String(item.account_id ?? item.code ?? index),
    title: text(item.name, 'Account'),
    subtitle: text(item.code) || undefined,
    amounts: [{ value: number(item[amountKey]) }],
  }));
}

function activityRows(value: unknown): FinancialRow[] {
  return records(value).map((item, index) => ({
    key: `${text(item.description, 'Activity')}-${index}`,
    title: text(item.description, 'Activity'),
    subtitle: text(item.type).replaceAll('_', ' ') || undefined,
    amounts: [{ value: number(item.amount) }],
  }));
}

function profitOrLoss(data: UnknownRecord): FinancialReportModel {
  const filters = record(data.filters);
  const summary = record(data.summary);
  const stock = record(data.stock);
  const netProfit = number(summary.net_profit);

  return {
    period: rangeLabel(filters),
    metrics: [
      {
        key: 'income',
        label: 'Total income',
        value: number(summary.total_income),
        format: 'money',
      },
      {
        key: 'expenses',
        label: 'Total expenses',
        value: number(summary.total_expenses),
        format: 'money',
      },
      {
        key: 'net-profit',
        label: netProfit >= 0 ? 'Net profit' : 'Net loss',
        value: netProfit,
        format: 'money',
        tone: netProfit >= 0 ? 'positive' : 'negative',
      },
      {
        key: 'margin',
        label: 'Profit margin',
        value: number(summary.profit_margin),
        format: 'percent',
      },
    ],
    sections: [
      {
        key: 'income',
        title: 'Income',
        rows: accountRows(data.income, 'amount'),
        total: number(summary.total_income),
        totalLabel: 'Total income',
      },
      {
        key: 'expenses',
        title: 'Expenses',
        rows: accountRows(data.expenses, 'amount'),
        total: number(summary.total_expenses),
        totalLabel: 'Total expenses',
      },
      {
        key: 'inventory',
        title: 'Inventory',
        rows: [
          {
            key: 'opening-stock',
            title: 'Opening stock',
            amounts: [{ value: number(stock.opening_stock) }],
          },
          {
            key: 'closing-stock',
            title: 'Closing stock',
            amounts: [{ value: number(stock.closing_stock) }],
          },
        ],
      },
    ],
  };
}

function financialPosition(data: UnknownRecord): FinancialReportModel {
  const filters = record(data.filters);
  const summary = record(data.summary);
  const balanced = summary.balance_check === true;

  return {
    period: rangeLabel(filters),
    metrics: [
      {
        key: 'assets',
        label: 'Total assets',
        value: number(summary.total_assets),
        format: 'money',
      },
      {
        key: 'liabilities',
        label: 'Total liabilities',
        value: number(summary.total_liabilities),
        format: 'money',
      },
      {
        key: 'equity',
        label: 'Total equity',
        value: number(summary.total_equity),
        format: 'money',
      },
      {
        key: 'status',
        label: 'Accounting equation',
        value: balanced ? 'Ballie' : 'Out of balance',
        format: 'text',
        tone: balanced ? 'success' : 'warning',
      },
    ],
    sections: [
      {
        key: 'assets',
        title: 'Assets',
        rows: accountRows(data.assets, 'balance'),
        total: number(summary.total_assets),
        totalLabel: 'Total assets',
      },
      {
        key: 'liabilities',
        title: 'Liabilities',
        rows: accountRows(data.liabilities, 'balance'),
        total: number(summary.total_liabilities),
        totalLabel: 'Total liabilities',
      },
      {
        key: 'equity',
        title: 'Equity',
        rows: [
          ...accountRows(data.equity, 'balance'),
          {
            key: 'retained-earnings',
            title: 'Retained earnings',
            amounts: [{ value: number(summary.retained_earnings) }],
          },
        ],
        total: number(summary.total_equity),
        totalLabel: 'Total equity',
      },
    ],
  };
}

function cashFlows(data: UnknownRecord): FinancialReportModel {
  const filters = record(data.filters);
  const summary = record(data.summary);
  const netCashFlow = number(summary.net_cash_flow);

  return {
    period: rangeLabel(filters),
    metrics: [
      {
        key: 'opening',
        label: 'Opening cash',
        value: number(summary.opening_cash),
        format: 'money',
      },
      {
        key: 'net',
        label: 'Net cash flow',
        value: netCashFlow,
        format: 'money',
        tone: netCashFlow >= 0 ? 'positive' : 'negative',
      },
      {
        key: 'closing',
        label: 'Closing cash',
        value: number(summary.closing_cash),
        format: 'money',
      },
      {
        key: 'calculated-closing',
        label: 'Calculated closing',
        value: number(summary.calculated_closing_cash),
        format: 'money',
      },
    ],
    sections: [
      {
        key: 'operating',
        title: 'Operating activities',
        rows: activityRows(data.operating),
        total: number(summary.operating_total),
        totalLabel: 'Net operating cash flow',
      },
      {
        key: 'investing',
        title: 'Investing activities',
        rows: activityRows(data.investing),
        total: number(summary.investing_total),
        totalLabel: 'Net investing cash flow',
      },
      {
        key: 'financing',
        title: 'Financing activities',
        rows: activityRows(data.financing),
        total: number(summary.financing_total),
        totalLabel: 'Net financing cash flow',
      },
    ],
  };
}

function trialBalance(data: UnknownRecord): FinancialReportModel {
  const filters = record(data.filters);
  const summary = record(data.summary);
  const balanced = summary.balanced === true;
  const rows = records(data.records).map((item, index): FinancialRow => ({
    key: String(item.account_id ?? item.code ?? index),
    title: text(item.name, 'Account'),
    subtitle: [text(item.code), text(item.group)].filter(Boolean).join(' · ') || undefined,
    amounts: [
      { label: 'Debit', value: number(item.debit_amount) },
      { label: 'Credit', value: number(item.credit_amount) },
    ],
  }));

  return {
    period: rangeLabel(filters),
    metrics: [
      {
        key: 'debits',
        label: 'Total debits',
        value: number(summary.total_debits),
        format: 'money',
      },
      {
        key: 'credits',
        label: 'Total credits',
        value: number(summary.total_credits),
        format: 'money',
      },
      {
        key: 'difference',
        label: 'Difference',
        value: number(summary.difference),
        format: 'money',
      },
      {
        key: 'status',
        label: 'Status',
        value: balanced ? 'Ballie' : 'Out of balance',
        format: 'text',
        tone: balanced ? 'success' : 'warning',
      },
    ],
    sections: [
      {
        key: 'accounts',
        title: 'Ledger balances',
        rows,
        totalAmounts: [
          { label: 'Debit', value: number(summary.total_debits) },
          { label: 'Credit', value: number(summary.total_credits) },
        ],
        totalLabel: 'Totals',
      },
    ],
  };
}

export function isFinancialReportKey(key: string): boolean {
  return FINANCIAL_REPORT_KEYS.has(key);
}

export function buildFinancialReportModel(
  key: string,
  value: unknown,
): FinancialReportModel | null {
  const data = record(value);
  switch (key) {
    case 'reports.financial.profit_loss':
      return profitOrLoss(data);
    case 'reports.financial.balance_sheet':
      return financialPosition(data);
    case 'reports.financial.cash_flow':
      return cashFlows(data);
    case 'reports.financial.trial_balance':
      return trialBalance(data);
    default:
      return null;
  }
}
