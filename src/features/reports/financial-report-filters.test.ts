import {
  defaultFinancialReportDates,
  financialReportDateMode,
  financialReportPdfFileName,
  financialReportQuery,
  financialReportSnapshotKey,
  validateFinancialReportDates,
} from '@/features/reports/financial-report-filters';

describe('financial report date filters', () => {
  const selection = {
    fromDate: '2026-08-01',
    toDate: '2026-08-27',
    asOfDate: '2026-08-27',
  };

  it('defaults to the current month and local current date', () => {
    expect(defaultFinancialReportDates(new Date(2026, 7, 27, 16, 30))).toEqual(selection);
  });

  it('uses an as-of date for the statement of financial position', () => {
    const key = 'reports.financial.balance_sheet';
    expect(financialReportDateMode(key)).toBe('as-of');
    expect(financialReportQuery(key, selection)).toEqual({ as_of_date: '2026-08-27' });
    expect(financialReportPdfFileName(key, selection)).toBe(
      'statement-of-financial-position-2026-08-27.pdf',
    );
  });

  it.each([
    ['reports.financial.profit_loss', 'statement-of-profit-or-loss'],
    ['reports.financial.cash_flow', 'statement-of-cash-flows'],
    ['reports.financial.trial_balance', 'trial-balance'],
  ])('uses From and To for %s', (key, fileStem) => {
    expect(financialReportDateMode(key)).toBe('range');
    expect(financialReportQuery(key, selection)).toEqual({
      from_date: '2026-08-01',
      to_date: '2026-08-27',
    });
    expect(financialReportPdfFileName(key, selection)).toBe(
      `${fileStem}-2026-08-01-to-2026-08-27.pdf`,
    );
  });

  it('rejects a reversed period', () => {
    expect(
      validateFinancialReportDates('reports.financial.trial_balance', {
        ...selection,
        fromDate: '2026-08-28',
      }),
    ).toBe('The From date cannot be after the To date.');
  });

  it('builds a stable cache key for the selected period', () => {
    expect(
      financialReportSnapshotKey('reports.financial.profit_loss', {
        to_date: '2026-08-27',
        from_date: '2026-08-01',
      }),
    ).toBe('report.reports.financial.profit_loss.from_date-2026-08-01.to_date-2026-08-27');
  });
});
