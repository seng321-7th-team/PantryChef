/** Restaurant-local time zone for the Sprint 3 MVP (#181, #156). */
export const RESTAURANT_TIME_ZONE = 'Europe/Istanbul';

/**
 * Start of the restaurant's current calendar day as an RFC 3339 date-time with its UTC offset, for
 * example `2026-12-05T00:00:00+03:00`. The offset is the zone's offset at `now`; Istanbul keeps
 * +03:00 all year, so it is also the offset at midnight.
 */
export function restaurantDayStart(now: Date, timeZone: string = RESTAURANT_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZoneName: 'longOffset',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  const zone = part('timeZoneName');
  const offset = zone === 'GMT' ? '+00:00' : zone.replace('GMT', '');
  return `${part('year')}-${part('month')}-${part('day')}T00:00:00${offset}`;
}

/** Whether `createdAt` falls on or after the start of the restaurant day of `now`. */
export function createdToday(createdAt: string, now: Date): boolean {
  return Date.parse(createdAt) >= Date.parse(restaurantDayStart(now));
}
