import type { DashboardDailyRevenue } from '@/api/dashboard';
import {
  buildRevenueChartGeometry,
  compactAmount,
  dashboardMonthKey,
  nearestRevenuePointIndex,
  revenueForMonth,
} from '@/features/home/monthly-revenue-chart';

const revenue: DashboardDailyRevenue[] = [
  { date: 'Jul 31', date_iso: '2026-07-31', amount: 800 },
  { date: 'Aug 02', date_iso: '2026-08-02T16:00:00+01:00', amount: 2_000 },
  { date: 'Aug 01', date_iso: '2026-08-01', amount: 1_000 },
];

describe('monthly revenue chart', () => {
  it('uses the snapshot month and keeps only its sorted daily values', () => {
    const month = dashboardMonthKey('2026-08-28T12:00:00.000Z');

    expect(month).toBe('2026-08');
    expect(revenueForMonth(revenue, month).map((point) => point.date_iso)).toEqual([
      '2026-08-01',
      '2026-08-02T16:00:00+01:00',
    ]);
  });

  it('builds finite geometry for zero, one, and multiple values', () => {
    expect(buildRevenueChartGeometry([], 280, 96)).toMatchObject({
      areaPath: '',
      coordinates: [],
      linePath: '',
      peak: 0,
    });

    const onePoint = buildRevenueChartGeometry([revenue[1]], 280, 96);
    expect(onePoint.coordinates[0]).toMatchObject({ x: 140, amount: 2_000 });
    expect(onePoint.areaPath).toBe('');
    expect(onePoint.linePath).not.toContain('NaN');

    const series = buildRevenueChartGeometry(revenue.slice(1), 280, 96);
    expect(series.areaPath).toContain('Z');
    expect(series.linePath).not.toContain('NaN');
    expect(series.peak).toBe(2_000);
  });

  it('formats compact chart values without hiding useful precision', () => {
    expect(compactAmount(999)).toBe('999');
    expect(compactAmount(2_000)).toBe('2K');
    expect(compactAmount(2_500_000)).toBe('2.5M');
  });

  it('selects the nearest daily point for taps and drags', () => {
    const chart = buildRevenueChartGeometry(
      [
        { date: 'Aug 01', date_iso: '2026-08-01', amount: 1_000 },
        { date: 'Aug 02', date_iso: '2026-08-02', amount: 2_000 },
        { date: 'Aug 03', date_iso: '2026-08-03', amount: 3_000 },
      ],
      280,
      96,
    );

    expect(nearestRevenuePointIndex([], 20)).toBeNull();
    expect(nearestRevenuePointIndex(chart.coordinates, Number.NaN)).toBeNull();
    expect(nearestRevenuePointIndex(chart.coordinates, -50)).toBe(0);
    expect(nearestRevenuePointIndex(chart.coordinates, 140)).toBe(1);
    expect(nearestRevenuePointIndex(chart.coordinates, 500)).toBe(2);
  });
});
