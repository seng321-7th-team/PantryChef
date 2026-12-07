import { describe, expect, it } from 'vitest';
import { createdToday, restaurantDayStart } from './restaurantDay';

describe('restaurantDayStart', () => {
  it('starts the Istanbul day at 21:00 UTC of the previous calendar day', () => {
    expect(restaurantDayStart(new Date('2026-12-04T20:59:59Z'))).toBe('2026-12-04T00:00:00+03:00');
    expect(restaurantDayStart(new Date('2026-12-04T21:00:00Z'))).toBe('2026-12-05T00:00:00+03:00');
    expect(restaurantDayStart(new Date('2026-12-05T12:00:00Z'))).toBe('2026-12-05T00:00:00+03:00');
  });

  it('uses the offset of another zone when one is given', () => {
    expect(restaurantDayStart(new Date('2026-12-05T12:00:00Z'), 'UTC')).toBe('2026-12-05T00:00:00+00:00');
  });
});

describe('createdToday', () => {
  const noon = new Date('2026-12-05T09:00:00Z');

  it('includes the first instant of the day and excludes the last second of the day before', () => {
    expect(createdToday('2026-12-04T21:00:00Z', noon)).toBe(true);
    expect(createdToday('2026-12-04T20:59:59Z', noon)).toBe(false);
    expect(createdToday('2026-12-05T00:00:00+03:00', noon)).toBe(true);
  });
});
