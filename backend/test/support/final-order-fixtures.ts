import { sql, type Kysely } from 'kysely';
import type { Database } from '../../src/database/database.types';
import { insertIngredient, insertUser } from './fixtures';
import { insertOrderableMenuItem } from './order-fixtures';
import { testRunSchema } from './test-run';

export const FINAL_ORDER_SCENARIOS = [
  'lifecycle',
  'pending_cancel',
  'late_cancel',
  'idempotency',
] as const;

export type FinalOrderScenario =
  (typeof FINAL_ORDER_SCENARIOS)[number];

export const FINAL_OPENING_STOCK = 1000;
export const FINAL_PORTION_QUANTITY = 300;

export interface FinalOrderFixture {
  scenario: FinalOrderScenario;
  waiterId: string;
  chefId: string;
  managerId: string;
  lateCancelWaiterId: string;
  ingredientId: string;
  menuItemId: string;
  idempotencyKey: string;
}

/**
 * Creates an independent order scenario in a dedicated test-run schema.
 *
 * Each scenario starts with the same inventory and recipe quantities.
 * Recreating a scenario in a fresh schema reproduces its business state.
 * Reusing an initialized schema is rejected rather than resetting data.
 */
export async function createFinalOrderFixture(
  db: Kysely<Database>,
  scenario: FinalOrderScenario,
): Promise<FinalOrderFixture> {
  const run = process.env.PANTRYCHEF_TEST_RUN;

  if (!run) {
    throw new Error('An isolated test run is required.');
  }

  const expectedSchema = testRunSchema(run, `s4_${scenario}`);

  return db.transaction().execute(async (trx) => {
    const result = await sql<{ schema_name: string }>`SELECT current_schema() AS schema_name`.execute(trx);

    if (result.rows[0]?.schema_name !== expectedSchema) {
      throw new Error('Unexpected Final order fixture schema.');
    }

    const ingredientName = `S4 Order Fixture ${scenario}`;

    const existing = await trx
      .selectFrom('ingredients')
      .select('id')
      .where(sql<string>`lower(name)`, '=', ingredientName.toLowerCase())
      .executeTakeFirst();

    if (existing) {
      throw new Error('Scenario already initialized; use a fresh test schema.');
    }

    const waiterId = await insertUser(trx, 'WAITER');
    const chefId = await insertUser(trx, 'CHEF');
    const managerId = await insertUser(trx, 'MANAGER');
    const lateCancelWaiterId = await insertUser(trx, 'WAITER');

    await trx.insertInto('user_permissions').values({
      user_id: lateCancelWaiterId,
      permission: 'ORDER_LATE_CANCEL',
    }).execute();

    const ingredientId = await insertIngredient(trx, {
      name: ingredientName,
      unit: 'g',
      active: true,
      onHand: FINAL_OPENING_STOCK,
      reserved: 0,
      lowStockThreshold: 200,
    });

    const menuItemId = await insertOrderableMenuItem(trx, {
      name: `S4 Menu ${scenario}`,
      price: '80.00',
      updatedBy: managerId,
      lines: [{
        ingredientId,
        quantity: String(FINAL_PORTION_QUANTITY),
      }],
    });

    return {
      scenario,
      waiterId,
      chefId,
      managerId,
      lateCancelWaiterId,
      ingredientId,
      menuItemId,
      idempotencyKey: `s4-order-${scenario}-001`,
    };
  });
}
