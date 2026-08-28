import type { DashboardDailyRevenue } from '@/api/dashboard';

export type RevenueChartCoordinate = {
  x: number;
  y: number;
  amount: number;
};

export type RevenueChartGeometry = {
  areaPath: string;
  coordinates: RevenueChartCoordinate[];
  linePath: string;
  peak: number;
};

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}/;

export function dashboardMonthKey(generatedAt?: string, now = new Date()): string {
  const snapshotDate = generatedAt ? new Date(generatedAt) : null;
  const referenceDate = snapshotDate && !Number.isNaN(snapshotDate.getTime()) ? snapshotDate : now;
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function revenueForMonth(
  revenue: DashboardDailyRevenue[] | undefined,
  monthKey: string,
): DashboardDailyRevenue[] {
  if (!revenue) return [];

  return revenue
    .filter(
      (point) => ISO_DATE_PATTERN.test(point.date_iso) && point.date_iso.slice(0, 7) === monthKey,
    )
    .map((point) => ({
      ...point,
      amount: Number.isFinite(Number(point.amount)) ? Number(point.amount) : 0,
    }))
    .sort((left, right) => left.date_iso.localeCompare(right.date_iso));
}

export function buildRevenueChartGeometry(
  revenue: DashboardDailyRevenue[],
  width: number,
  height: number,
): RevenueChartGeometry {
  const safeWidth = Math.max(0, width);
  const safeHeight = Math.max(0, height);
  const horizontalPadding = 8;
  const usableWidth = Math.max(0, safeWidth - horizontalPadding * 2);
  const topPadding = 8;
  const bottomPadding = 6;
  const usableHeight = Math.max(0, safeHeight - topPadding - bottomPadding);
  const peak = Math.max(0, ...revenue.map((point) => Math.max(0, point.amount)));
  const divisor = peak || 1;

  const coordinates = revenue.map((point, index) => {
    const x =
      revenue.length === 1
        ? safeWidth / 2
        : horizontalPadding + (index / (revenue.length - 1)) * usableWidth;
    const boundedAmount = Math.max(0, point.amount);
    const y = topPadding + (1 - boundedAmount / divisor) * usableHeight;
    return { x, y, amount: point.amount };
  });

  if (coordinates.length === 0) {
    return { areaPath: '', coordinates, linePath: '', peak };
  }

  const linePath = coordinates
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ');
  const first = coordinates[0];
  const last = coordinates[coordinates.length - 1];
  const areaPath =
    coordinates.length > 1
      ? `${linePath} L ${last.x} ${safeHeight} L ${first.x} ${safeHeight} Z`
      : '';

  return { areaPath, coordinates, linePath, peak };
}

export function nearestRevenuePointIndex(
  coordinates: RevenueChartCoordinate[],
  touchX: number,
): number | null {
  if (coordinates.length === 0 || !Number.isFinite(touchX)) return null;

  const firstX = coordinates[0].x;
  const lastX = coordinates[coordinates.length - 1].x;
  const boundedX = Math.min(Math.max(touchX, firstX), lastX);
  let nearestIndex = 0;
  let nearestDistance = Math.abs(coordinates[0].x - boundedX);

  for (let index = 1; index < coordinates.length; index += 1) {
    const distance = Math.abs(coordinates[index].x - boundedX);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestIndex = index;
    }
  }

  return nearestIndex;
}

export function compactAmount(value: number): string {
  const absolute = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  const units = [
    { threshold: 1_000_000_000, suffix: 'B' },
    { threshold: 1_000_000, suffix: 'M' },
    { threshold: 1_000, suffix: 'K' },
  ];
  const unit = units.find(({ threshold }) => absolute >= threshold);

  if (!unit) return `${sign}${Math.round(absolute).toLocaleString()}`;
  const scaled = absolute / unit.threshold;
  const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  return `${sign}${Number(scaled.toFixed(digits))}${unit.suffix}`;
}
