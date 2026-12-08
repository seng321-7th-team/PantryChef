import { normalizeDateTime } from './date-time';

describe('normalizeDateTime', () => {
  it.each([
    ['2026-12-01T09:00:00Z', '2026-12-01T09:00:00Z'],
    ['2026-12-01t09:00:00z', '2026-12-01T09:00:00Z'],
    ['2026-12-01T09:00:00.5Z', '2026-12-01T09:00:00.5Z'],
    ['2026-12-01T09:00:00.123456789Z', '2026-12-01T09:00:00.123456789Z'],
    ['2026-12-01T12:30:00+03:30', '2026-12-01T09:00:00Z'],
    ['2026-12-31T23:30:00-01:00', '2027-01-01T00:30:00Z'],
    ['2026-12-01T09:00:00+00:00', '2026-12-01T09:00:00Z'],
    ['2026-12-01T09:00:00-00:00', '2026-12-01T09:00:00Z'],
    ['2028-02-29T00:00:00Z', '2028-02-29T00:00:00Z'],
    ['2000-02-29T00:00:00Z', '2000-02-29T00:00:00Z'],
    ['0001-01-01T00:00:00Z', '0001-01-01T00:00:00Z'],
    ['9999-12-31T23:59:59.999999Z', '9999-12-31T23:59:59.999999Z'],
    ['0050-06-01T00:00:00Z', '0050-06-01T00:00:00Z'],
  ])('%s → %s', (value, expected) => {
    expect(normalizeDateTime(value)).toBe(expected);
  });

  it.each([
    ['a date without a time', '2026-12-01'],
    ['a time without an offset', '2026-12-01T09:00:00'],
    ['a space instead of T', '2026-12-01 09:00:00Z'],
    ['February 29 in a common year', '2026-02-29T00:00:00Z'],
    ['February 29 in 1900', '1900-02-29T00:00:00Z'],
    ['April 31', '2026-04-31T00:00:00Z'],
    ['month 13', '2026-13-01T00:00:00Z'],
    ['month 00', '2026-00-01T00:00:00Z'],
    ['day 00', '2026-12-00T00:00:00Z'],
    ['hour 24', '2026-12-01T24:00:00Z'],
    ['minute 60', '2026-12-01T09:60:00Z'],
    ['a leap second', '2026-12-31T23:59:60Z'],
    ['offset hour 24', '2026-12-01T09:00:00+24:00'],
    ['offset minute 60', '2026-12-01T09:00:00+01:60'],
    ['year 0000', '0000-06-01T00:00:00Z'],
    ['an instant before year 1 in UTC', '0001-01-01T00:30:00+01:00'],
    ['an instant after year 9999 in UTC', '9999-12-31T23:30:00-01:00'],
    ['a trailing character', '2026-12-01T09:00:00Zx'],
    ['an empty fraction', '2026-12-01T09:00:00.Z'],
  ])('rejects %s', (_name, value) => {
    expect(normalizeDateTime(value)).toBeUndefined();
  });

  describe('fractional seconds', () => {
    const nine = '123456789';
    /** 150 digits: longer than PostgreSQL reads (22007). */
    const long = `${nine}${'9'.repeat(141)}`;

    it.each([
      [0, '', ''],
      [1, '.5', '.5'],
      [6, '.123456', '.123456'],
      [9, `.${nine}`, `.${nine}`],
      [10, `.${nine}9`, `.${nine}`],
      [150, `.${long}`, `.${nine}`],
    ])('%i fractional digits: keeps at most nine, with Z and with +03:00', (_digits, fraction, expected) => {
      expect(normalizeDateTime(`2026-12-01T09:00:00${fraction}Z`)).toBe(`2026-12-01T09:00:00${expected}Z`);
      expect(normalizeDateTime(`2026-12-01T12:00:00${fraction}+03:00`)).toBe(`2026-12-01T09:00:00${expected}Z`);
    });

    it.each([
      ['2026-12-01T09:00:00', 'Z'],
      ['2026-12-01T12:00:00', '+03:00'],
      ['2026-12-31T23:30:00', '-01:00'],
    ])('reads %s.<150 digits>%s as the nine-digit form of the same instant', (dateTime, offset) => {
      const truncated = normalizeDateTime(`${dateTime}.${long}${offset}`);

      expect(truncated).toBeDefined();
      expect(truncated).toBe(normalizeDateTime(`${dateTime}.${nine}${offset}`));
    });

    it('drops the extra digits without rounding them into the next second', () => {
      expect(normalizeDateTime(`2026-12-31T23:59:59.${'9'.repeat(150)}Z`)).toBe('2026-12-31T23:59:59.999999999Z');
    });

    it.each([
      ['a long fraction without an offset', `2026-12-01T09:00:00.${long}`],
      ['a long fraction followed by a stray character', `2026-12-01T09:00:00.${long}xZ`],
      ['a long fraction on a day that does not exist', `2026-02-30T09:00:00.${long}Z`],
      ['a long fraction in a leap second', `2026-12-31T23:59:60.${long}Z`],
      ['a second decimal point', '2026-12-01T09:00:00.123.456Z'],
      ['digits after the seconds without a decimal point', '2026-12-01T09:00:00123Z'],
    ])('still rejects %s', (_name, value) => {
      expect(normalizeDateTime(value)).toBeUndefined();
    });
  });
});
