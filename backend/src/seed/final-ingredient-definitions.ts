/**
 * Shared ingredient definitions for the Final loader and isolated tests.
 * Names remain environment-specific to preserve existing fixture identities.
 */
export const FINAL_LOW_STOCK_COUNT = 51;
export const FINAL_LOW_STOCK_THRESHOLD = 200;
export const FINAL_INGREDIENT_UNIT = 'g' as const;

export interface DemoIngredientDefinition {
  name: string;
  onHand: number;
  active: boolean;
}

export function finalIngredientDefinitions(
  prefix: 'S4 Demo' | 'S4 Fixture',
): DemoIngredientDefinition[] {
  return [
    ...Array.from({ length: FINAL_LOW_STOCK_COUNT }, (_, index) => ({
      name: `${prefix} Low Stock ${String(index + 1).padStart(3, '0')}`,
      onHand: 100,
      active: true,
    })),
    {
      name: `${prefix} Sufficient Stock`,
      onHand: 500,
      active: true,
    },
    {
      name: `${prefix} Inactive Low Stock`,
      onHand: 0,
      active: false,
    },
  ];
}
