import { buildFinancialReportModel } from '@/features/reports/financial-report-model';

describe('financial report models', () => {
  it('builds statement of profit or loss sections and totals', () => {
    const model = buildFinancialReportModel('reports.financial.profit_loss', {
      filters: { from_date: '2026-08-01', to_date: '2026-08-31' },
      summary: {
        total_income: 2_000_000,
        total_expenses: 750_000,
        net_profit: 1_250_000,
        profit_margin: 62.5,
      },
      income: [{ account_id: 1, code: '4000', name: 'Sales', amount: 2_000_000 }],
      expenses: [{ account_id: 2, code: '5000', name: 'Rent', amount: 750_000 }],
      stock: { opening_stock: 100_000, closing_stock: 140_000 },
    });

    expect(model?.period).toBe('2026-08-01 to 2026-08-31');
    expect(model?.metrics.find(({ key }) => key === 'net-profit')?.value).toBe(1_250_000);
    expect(model?.sections[0]).toMatchObject({ title: 'Income', total: 2_000_000 });
    expect(model?.sections[0].rows[0]).toMatchObject({ title: 'Sales', subtitle: '4000' });
  });

  it('adds retained earnings to the equity presentation', () => {
    const model = buildFinancialReportModel('reports.financial.balance_sheet', {
      filters: { as_of_date: '2026-08-31' },
      assets: [{ account_id: 1, code: '1000', name: 'Cash', balance: 500_000 }],
      liabilities: [{ account_id: 2, code: '2000', name: 'Loan', balance: 200_000 }],
      equity: [{ account_id: 3, code: '3000', name: 'Capital', balance: 250_000 }],
      summary: {
        total_assets: 500_000,
        total_liabilities: 200_000,
        total_equity: 300_000,
        retained_earnings: 50_000,
        balance_check: true,
      },
    });

    expect(model?.metrics.find(({ key }) => key === 'status')?.value).toBe('Ballie');
    expect(model?.sections.find(({ key }) => key === 'equity')?.rows.at(-1)).toMatchObject({
      title: 'Retained earnings',
      amounts: [{ value: 50_000 }],
    });
  });

  it('builds cash-flow activity sections without serializing the arrays', () => {
    const model = buildFinancialReportModel('reports.financial.cash_flow', {
      filters: { from_date: '2026-08-01', to_date: '2026-08-31' },
      operating: [{ description: 'Sales', amount: 1_000_000, type: 'income' }],
      investing: [{ description: 'Investment in Vehicle', amount: -200_000, type: 'investing' }],
      financing: [],
      summary: {
        operating_total: 1_000_000,
        investing_total: -200_000,
        financing_total: 0,
        net_cash_flow: 800_000,
        opening_cash: 100_000,
        closing_cash: 900_000,
        calculated_closing_cash: 900_000,
      },
    });

    expect(model?.sections.map(({ title }) => title)).toEqual([
      'Operating activities',
      'Investing activities',
      'Financing activities',
    ]);
    expect(model?.sections[1].rows[0].amounts[0].value).toBe(-200_000);
  });

  it('keeps trial-balance debit and credit values in separate columns', () => {
    const model = buildFinancialReportModel('reports.financial.trial_balance', {
      filters: { from_date: '2026-08-01', to_date: '2026-08-31' },
      summary: { total_debits: 2_000_000, total_credits: 2_000_000, difference: 0, balanced: true },
      records: [
        {
          account_id: 1,
          code: '1000',
          name: 'Cash',
          group: 'Current assets',
          debit_amount: 2_000_000,
          credit_amount: 0,
        },
      ],
    });

    expect(model?.sections[0].rows[0]).toMatchObject({
      title: 'Cash',
      subtitle: '1000 · Current assets',
      amounts: [
        { label: 'Debit', value: 2_000_000 },
        { label: 'Credit', value: 0 },
      ],
    });
    expect(model?.sections[0].totalAmounts).toEqual([
      { label: 'Debit', value: 2_000_000 },
      { label: 'Credit', value: 2_000_000 },
    ]);
    expect(model?.metrics.find(({ key }) => key === 'status')?.value).toBe('Ballie');
  });
});
