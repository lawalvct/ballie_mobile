export type CalendarMonth = { year: number; month: number };

export type CalendarCell = { key: string; date: string | null };

export const weekdayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

const monthNames = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function isoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseIsoDate(value: string): (CalendarMonth & { day: number }) | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function isValidIsoDate(value: string): boolean {
  return parseIsoDate(value) !== null;
}

export function toIsoDate(value: Date): string {
  return isoDate(value.getFullYear(), value.getMonth() + 1, value.getDate());
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function shiftMonth(value: CalendarMonth, delta: number): CalendarMonth {
  const zeroBased = value.year * 12 + (value.month - 1) + delta;
  return { year: Math.floor(zeroBased / 12), month: (((zeroBased % 12) + 12) % 12) + 1 };
}

export function monthLabel(value: CalendarMonth): string {
  return `${monthNames[value.month - 1]} ${value.year}`;
}

export function monthOf(value: string, fallback: Date = new Date()): CalendarMonth {
  const parsed = parseIsoDate(value);
  if (parsed) return { year: parsed.year, month: parsed.month };
  return { year: fallback.getFullYear(), month: fallback.getMonth() + 1 };
}

export function buildMonthGrid({ year, month }: CalendarMonth): CalendarCell[] {
  const leading = new Date(year, month - 1, 1).getDay();
  const total = daysInMonth(year, month);
  const cells: CalendarCell[] = [];
  for (let index = 0; index < leading; index += 1) {
    cells.push({ key: `blank-${year}-${month}-${index}`, date: null });
  }
  for (let day = 1; day <= total; day += 1) {
    const date = isoDate(year, month, day);
    cells.push({ key: date, date });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ key: `trail-${year}-${month}-${cells.length}`, date: null });
  }
  return cells;
}

export function readableDate(value: string): string {
  const parsed = parseIsoDate(value);
  if (!parsed) return value;
  return `${String(parsed.day).padStart(2, '0')} ${monthNames[parsed.month - 1].slice(0, 3)} ${parsed.year}`;
}

export function isDateDisabled(date: string, minimumDate?: string, maximumDate?: string): boolean {
  if (minimumDate && isValidIsoDate(minimumDate) && date < minimumDate) return true;
  if (maximumDate && isValidIsoDate(maximumDate) && date > maximumDate) return true;
  return false;
}
