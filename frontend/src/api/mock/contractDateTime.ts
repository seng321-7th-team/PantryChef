// `format: date-time` checks for the mock's `from` and `to` (GET /orders). It follows the RFC 3339
// `date-time` grammar for the forms it accepts, but it is not a complete RFC 3339 implementation:
// - a leap second (`:60`) is rejected, because a JavaScript Date cannot represent it;
// - the space separator that RFC 3339 allows applications to use instead of `T` is rejected.
// The backend's date-time parsing is not decided yet (no `GET /orders` implementation), so the
// mock does not stand for it in these edge cases.

const DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|([+-])(\d{2}):(\d{2}))$/;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * The instant (milliseconds since the epoch) of a date-time string, or `null` when it is not a
 * valid date-time: wrong form, a month, day, hour, minute or second out of range (for example
 * 30 February, 29 February outside a leap year, or 24:00), or an offset outside ±23:59.
 * `Date.parse` would move such values into the next day or month instead of rejecting them, so
 * it runs only after these checks. Fractional seconds are accepted with any number of digits;
 * the instant keeps milliseconds.
 */
export function parseContractDateTime(value: string): number | null {
  const parts = DATE_TIME.exec(value);
  if (!parts) return null;
  const [year, month, day, hour, minute, second] = parts.slice(1, 7).map(Number) as [number, number, number, number, number, number];
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;
  if (parts[7] !== undefined && (Number(parts[8]) > 23 || Number(parts[9]) > 59)) return null;
  const instant = Date.parse(value);
  return Number.isNaN(instant) ? null : instant;
}
