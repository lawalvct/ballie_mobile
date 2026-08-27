import {
  buildMonthGrid,
  isDateDisabled,
  isValidIsoDate,
  monthLabel,
  monthOf,
  readableDate,
  shiftMonth,
  toIsoDate,
} from './calendar';

describe('calendar helpers', () => {
  it('accepts only real calendar dates', () => {
    expect(isValidIsoDate('2026-08-27')).toBe(true);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('27/08/2026')).toBe(false);
    expect(isValidIsoDate('')).toBe(false);
  });

  it('formats local dates without timezone drift', () => {
    expect(toIsoDate(new Date(2026, 0, 1))).toBe('2026-01-01');
    expect(toIsoDate(new Date(2026, 11, 31, 23, 30))).toBe('2026-12-31');
  });

  it('moves across month and year boundaries', () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth({ year: 2026, month: 8 }, -20)).toEqual({ year: 2024, month: 12 });
    expect(monthLabel({ year: 2026, month: 8 })).toBe('August 2026');
  });

  it('opens on the selected month, falling back to the given month', () => {
    expect(monthOf('2026-03-15')).toEqual({ year: 2026, month: 3 });
    expect(monthOf('', new Date(2026, 7, 27))).toEqual({ year: 2026, month: 8 });
    expect(monthOf('not-a-date', new Date(2026, 7, 27))).toEqual({ year: 2026, month: 8 });
  });

  it('builds a padded grid aligned to the weekday of the first day', () => {
    const grid = buildMonthGrid({ year: 2026, month: 8 });
    // 1 Aug 2026 is a Saturday, so six leading blanks.
    expect(grid.slice(0, 6).every((cell) => cell.date === null)).toBe(true);
    expect(grid[6].date).toBe('2026-08-01');
    expect(grid.filter((cell) => cell.date !== null)).toHaveLength(31);
    expect(grid.length % 7).toBe(0);

    const february = buildMonthGrid({ year: 2024, month: 2 });
    expect(february.filter((cell) => cell.date !== null)).toHaveLength(29);
  });

  it('disables dates outside the allowed bounds', () => {
    expect(isDateDisabled('2026-08-10', '2026-08-12', undefined)).toBe(true);
    expect(isDateDisabled('2026-08-14', undefined, '2026-08-12')).toBe(true);
    expect(isDateDisabled('2026-08-12', '2026-08-01', '2026-08-31')).toBe(false);
    expect(isDateDisabled('2026-08-12', '', '')).toBe(false);
  });

  it('renders a short human readable label', () => {
    expect(readableDate('2026-08-27')).toBe('27 Aug 2026');
    expect(readableDate('')).toBe('');
  });
});
