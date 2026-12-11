import type { Selectable } from 'kysely';
import type { IngredientsTable } from '../../database/database.types';
import type { Ingredient } from './ingredient.types';

export type IngredientRow = Selectable<IngredientsTable>;

/** `ingredients` row → `Ingredient` (camelCase, `numeric` as a number, ISO timestamps). */
export function toIngredient(row: IngredientRow): Ingredient {
  return {
    id: row.id,
    name: row.name,
    unit: row.unit,
    lowStockThreshold: Number(row.low_stock_threshold),
    active: row.active,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
