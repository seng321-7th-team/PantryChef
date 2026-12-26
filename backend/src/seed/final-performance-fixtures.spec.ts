import {
  PERFORMANCE_FIXTURE_CONFIG,
  performanceMenuItemDefinitions,
  performanceOrderDefinitions,
} from './final-performance-fixtures';

describe('S4-11 performance fixture definitions', () => {
  it('targets only the dedicated performance environment', () => {
    expect(PERFORMANCE_FIXTURE_CONFIG.environment).toBe('performance');
    expect(PERFORMANCE_FIXTURE_CONFIG.database).toBe('pantrychef_s4_performance');
  });

  it('defines the required reference dataset', () => {
    expect(PERFORMANCE_FIXTURE_CONFIG.referenceOrderCount).toBe(500);
    expect(PERFORMANCE_FIXTURE_CONFIG.additionalMenuItemCount).toBe(19);
    expect(PERFORMANCE_FIXTURE_CONFIG.ingredientOpeningStock).toBe(100000);
  });

  it('generates 19 unique deterministic menu definitions', () => {
    const first = performanceMenuItemDefinitions();
    const second = performanceMenuItemDefinitions();

    expect(first).toEqual(second);
    expect(first).toHaveLength(19);
    expect(new Set(first.map((item) => item.name)).size).toBe(19);
    expect(first[0].name).toBe('S4 Performance Menu 001');
    expect(first[18].name).toBe('S4 Performance Menu 019');
    expect(first.every((item) => item.quantityPerPortion === 100)).toBe(true);
  });

  it('has enough ingredient stock for all reference orders', () => {
    const config = PERFORMANCE_FIXTURE_CONFIG;
    expect(
      config.referenceOrderCount * config.quantityPerPortion,
    ).toBeLessThanOrEqual(config.ingredientOpeningStock);
  });
});

describe('S4-11 performance reference orders', () => {
  const menuIds = Array.from(
    { length: 19 },
    (_, index) => `menu-${index + 1}`,
  );

  it('generates exactly 500 deterministic reference orders', () => {
    const orders = performanceOrderDefinitions(menuIds);

    expect(orders).toHaveLength(500);
    expect(orders).toEqual(performanceOrderDefinitions(menuIds));
    expect(orders[0].note).toBe('S4-PERFORMANCE-REFERENCE-001');
    expect(orders[499].note).toBe('S4-PERFORMANCE-REFERENCE-500');
  });

  it('uses unique persistent markers and valid idempotency keys', () => {
    const orders = performanceOrderDefinitions(menuIds);

    expect(new Set(orders.map((order) => order.note)).size).toBe(500);
    expect(new Set(orders.map((order) => order.idempotencyKey)).size).toBe(500);

    expect(orders.every((order) =>
      order.idempotencyKey.length >= 8 &&
      order.idempotencyKey.length <= 64
    )).toBe(true);
  });

  it('distributes single-portion orders across all 19 menu items', () => {
    const orders = performanceOrderDefinitions(menuIds);

    expect(new Set(orders.map((order) => order.menuItemId)).size).toBe(19);
    expect(orders.every((order) => order.quantity === 1)).toBe(true);
  });

  it('rejects missing or duplicate menu fixture IDs', () => {
    expect(() => performanceOrderDefinitions([])).toThrow();
    expect(() => performanceOrderDefinitions(
      Array(19).fill('duplicate'),
    )).toThrow();
  });
});
