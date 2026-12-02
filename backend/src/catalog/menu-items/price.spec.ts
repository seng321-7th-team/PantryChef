import { decimalPlaces, isPrice } from './price';

describe('decimalPlaces', () => {
  it.each([
    [0, 0],
    [12.34, 2],
    [1.1, 1],
    [1e-2, 2],
    [1e-7, 7],
    [1.5e-7, 8],
    [1e21, 0],
    [1.005, 3],
  ])('counts %p as %p', (value, expected) => {
    expect(decimalPlaces(value)).toBe(expected);
  });
});

describe('isPrice', () => {
  it.each([0, 0.01, 0.07, 0.29, 4.35, 12.34, 1e-2, 9999999999.99, 1e21])('accepts %p', (value) => {
    expect(isPrice(value)).toBe(true);
  });

  it.each([1e-7, 1.5e-7, 1.005, 0.001, 2.675, -0.01, Number.NaN, Number.POSITIVE_INFINITY, '5', null, undefined])(
    'rejects %p without throwing',
    (value) => {
      expect(() => isPrice(value)).not.toThrow();
      expect(isPrice(value)).toBe(false);
    },
  );
});
