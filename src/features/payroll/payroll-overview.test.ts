import { payrollEmployeeTotal, payrollReportData } from '@/features/payroll/payroll-overview';

describe('payroll overview normalization', () => {
  it('reads the employee total from a Laravel paginator envelope', () => {
    expect(payrollEmployeeTotal({ data: { total: 27, data: [] } })).toBe(27);
  });

  it('normalizes payroll report values without trusting nullable API fields', () => {
    const result = payrollReportData({
      data: {
        filters: { year: 2026 },
        summary: {
          total_periods: 2,
          total_gross: '4000000.50',
          total_deductions: null,
          total_net: 3500000,
          total_tax: '125000',
        },
        periods: [
          {
            id: 8,
            name: 'August payroll',
            status: 'APPROVED',
            pay_date: '2026-08-31',
            employees: 24,
            gross: '2000000',
            net: 1750000,
          },
        ],
      },
    });

    expect(result.year).toBe(2026);
    expect(result.totals).toEqual({
      periods: 2,
      gross: 4000000.5,
      deductions: 0,
      net: 3500000,
      tax: 125000,
    });
    expect(result.periods[0]).toEqual({
      id: 8,
      name: 'August payroll',
      status: 'approved',
      payDate: '2026-08-31',
      employees: 24,
      gross: 2000000,
      net: 1750000,
    });
  });

  it('falls back safely for malformed production responses', () => {
    expect(payrollEmployeeTotal({ data: { total: null } })).toBe(0);
    expect(payrollReportData({ data: { periods: 'invalid' } }).periods).toEqual([]);
  });
});
