import { sql, type Kysely } from 'kysely';
import type { Database } from '../../src/database/database.types';
import { insertIngredient } from './fixtures';

import {
  FINAL_INGREDIENT_UNIT,
  FINAL_LOW_STOCK_COUNT,
  FINAL_LOW_STOCK_THRESHOLD,
  finalIngredientDefinitions,
} from '../../src/seed/final-ingredient-definitions';

export { FINAL_LOW_STOCK_COUNT } from '../../src/seed/final-ingredient-definitions';

export interface FinalLowStockFixture {
  lowStockIds: string[];
  sufficientStockId: string;
  inactiveLowStockId: string;
}

/**
 * Test-only fixture for cross-page low-stock verification.
 *
 * Uses the existing isolated PostgreSQL test schemas.
 * Never resets existing inventory or overwrites business records.
 * Repeated sequential execution returns the same fixture identities.
 */
export async function createFinalLowStockFixture(
  db: Kysely<Database>,
): Promise<FinalLowStockFixture> {
  return db.transaction().execute(async (trx) => {
    const scope = await sql<{
      schema_name: string;
    }>`SELECT current_schema() AS schema_name`.execute(trx);

    const schema = scope.rows[0]?.schema_name;

    if (!schema || !/^pantrychef_run_[a-z0-9]+_[a-z0-9_]+$/.test(schema)) {
      throw new Error('Final low-stock fixtures require an isolated test schema.');
    }

    const ids: string[] = [];

    for (const definition of finalIngredientDefinitions('S4 Fixture')) {
      const existing = await trx
        .selectFrom('ingredients as i')
        .leftJoin('inventory as s', 's.ingredient_id', 'i.id')
        .select([
          'i.id',
          'i.name',
          'i.active',
          'i.unit',
          'i.low_stock_threshold',
          's.on_hand',
          's.reserved',
        ])
        .where(sql<string>`lower(i.name)`, '=', definition.name.toLowerCase())
        .executeTakeFirst();

      if (existing) {
        if (
          existing.name !== definition.name ||
          existing.active !== definition.active ||
          existing.unit !== FINAL_INGREDIENT_UNIT ||
          Number(existing.low_stock_threshold) !== FINAL_LOW_STOCK_THRESHOLD ||
          existing.on_hand === null ||
          existing.reserved === null ||
          Number(existing.on_hand) !== definition.onHand ||
          Number(existing.reserved) !== 0
        ) {
          throw new Error(`Fixture state conflict: ${definition.name}`);
        }

        ids.push(existing.id);
        continue;
      }

      const id = await insertIngredient(trx, {
        name: definition.name,
        unit: FINAL_INGREDIENT_UNIT,
        active: definition.active,
        lowStockThreshold: FINAL_LOW_STOCK_THRESHOLD,
        onHand: definition.onHand,
        reserved: 0,
      });

      ids.push(id);
    }

    return {
      lowStockIds: ids.slice(0, FINAL_LOW_STOCK_COUNT),
      sufficientStockId: ids[FINAL_LOW_STOCK_COUNT],
      inactiveLowStockId: ids[FINAL_LOW_STOCK_COUNT + 1],
    };
  });
}
