const PLAIN_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** A moment (default: now) as YYYY-MM-DD on this device's calendar. */
export function localDateOf(moment: Date = new Date()): string {
  return `${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`;
}

/**
 * The calendar date, as YYYY-MM-DD, that a synced or stored value refers to.
 *
 * The server used to send date-only fields (invoice date, due date, ...) as the
 * UTC instant of local midnight, so 11 Dec in Lagos arrived as
 * "2026-12-10T23:00:00.000000Z" and showed a day early when cut to 10
 * characters. The server now sends plain dates, but records cached on phones
 * before that change keep the old form, so both are read correctly:
 *
 * - "2026-12-11"                    -> "2026-12-11" (unchanged)
 * - "2026-12-10T23:00:00.000000Z"   -> "2026-12-11" on a Lagos device
 * - "2026-12-11 09:30:00" (no zone) -> "2026-12-11" (already local)
 * - a Date                          -> its date on this device's calendar
 * - empty                           -> ""; anything else -> first 10 characters, as before
 *
 * Parsed by hand rather than with `new Date(text)`: Hermes does not reliably
 * accept Laravel's six-digit fractional seconds.
 */
export function toCalendarDate(value: unknown): string {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : localDateOf(value);
  if (value === null || value === undefined) return '';

  const text = String(value).trim();
  if (!text || PLAIN_DATE.test(text)) return text;

  const match = TIMESTAMP.exec(text);
  if (!match) return text.slice(0, 10);

  const [, year, month, day, hour, minute, second = '0', zone] = match;
  if (!zone) return `${year}-${month}-${day}`;

  let offsetMinutes = 0;
  if (zone.toUpperCase() !== 'Z') {
    const sign = zone.startsWith('-') ? -1 : 1;
    const digits = zone.slice(1).replace(':', '');
    offsetMinutes = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4)));
  }

  const utcMillis =
    Date.UTC(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second),
    ) -
    offsetMinutes * 60_000;

  return localDateOf(new Date(utcMillis));
}
