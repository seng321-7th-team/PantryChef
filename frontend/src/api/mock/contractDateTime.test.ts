import { describe, expect, it } from 'vitest';
import { parseContractDateTime } from './contractDateTime';

describe('parseContractDateTime', () => {
  it.each([
    ['2026-12-03T00:00:00Z', Date.UTC(2026, 11, 3)],
    ['2026-12-03T03:00:00+03:00', Date.UTC(2026, 11, 3)],
    ['2026-12-02T19:00:00-05:00', Date.UTC(2026, 11, 3)],
    ['2026-12-03t00:00:00z', Date.UTC(2026, 11, 3)],
    ['2026-12-03T00:00:00.5Z', Date.UTC(2026, 11, 3, 0, 0, 0, 500)],
    ['2026-12-03T00:00:00.123456789Z', Date.UTC(2026, 11, 3, 0, 0, 0, 123)],
    ['2026-12-03T10:00:00+05:30', Date.UTC(2026, 11, 3, 4, 30)],
    ['2028-02-29T12:00:00Z', Date.UTC(2028, 1, 29, 12)],
    ['2000-02-29T00:00:00Z', Date.UTC(2000, 1, 29)],
  ])('accepts %s', (value, instant) => {
    expect(parseContractDateTime(value)).toBe(instant);
  });

  it.each([
    '2026-02-30T00:00:00Z', // no 30 February
    '2026-02-29T00:00:00Z', // 2026 is not a leap year
    '1900-02-29T00:00:00Z', // nor is 1900
    '2026-04-31T00:00:00Z',
    '2026-13-01T00:00:00Z',
    '2026-00-10T00:00:00Z',
    '2026-12-00T00:00:00Z',
    '2026-12-03T24:00:00Z',
    '2026-12-03T23:60:00Z',
    '2026-12-03T23:59:60Z', // leap second: valid RFC 3339, not representable here
    '2026-12-03T00:00:00+24:00',
    '2026-12-03T00:00:00+05:60',
    '2026-12-03T00:00:00', // no offset
    '2026-12-03', // no time
    '2026-12-03 00:00:00Z', // space separator
    '2026-12-03T00:00Z', // no seconds
    'tomorrow',
  ])('rejects %s', (value) => {
    expect(parseContractDateTime(value)).toBeNull();
  });
});
