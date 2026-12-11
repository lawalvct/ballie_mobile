import { localDateOf, toCalendarDate } from './calendar-date';

const localDateOfInstant = (iso: string) => localDateOf(new Date(Date.parse(iso)));

describe('toCalendarDate', () => {
  it('returns plain calendar dates unchanged', () => {
    expect(toCalendarDate('2026-12-11')).toBe('2026-12-11');
  });

  it('reads the old Laravel form as the local calendar date of that instant', () => {
    // Lagos midnight on 11 Dec, as the server used to send it.
    expect(toCalendarDate('2026-12-10T23:00:00.000000Z')).toBe(
      localDateOfInstant('2026-12-10T23:00:00.000Z'),
    );
    expect(toCalendarDate('2026-12-11T00:00:00+01:00')).toBe(
      localDateOfInstant('2026-12-10T23:00:00.000Z'),
    );
    expect(toCalendarDate('2026-12-11T09:46:33-0500')).toBe(
      localDateOfInstant('2026-12-11T14:46:33.000Z'),
    );
  });

  it('keeps the written date when a timestamp has no time zone', () => {
    expect(toCalendarDate('2026-12-11 23:30:00')).toBe('2026-12-11');
    expect(toCalendarDate('2026-12-11T00:15')).toBe('2026-12-11');
  });

  it('handles dates, empty values and anything unrecognised', () => {
    expect(toCalendarDate(new Date(2026, 11, 11, 0, 30))).toBe('2026-12-11');
    expect(toCalendarDate(new Date('invalid'))).toBe('');
    expect(toCalendarDate(undefined)).toBe('');
    expect(toCalendarDate(null)).toBe('');
    expect(toCalendarDate('')).toBe('');
    expect(toCalendarDate('11/12/2026 extra')).toBe('11/12/2026');
  });
});

describe('localDateOf', () => {
  it('formats a moment on the device calendar', () => {
    expect(localDateOf(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});
