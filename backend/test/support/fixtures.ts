import type { Kysely } from 'kysely';
import type { Database, Role, Unit } from '../../src/database/database.types';

/**
 * Small insert helpers for database tests. They write the rows directly, so a test can set up
 * any state without going through the services under test.
 */

let counter = 0;
function next(): number {
  counter += 1;
  return counter;
}

export async function insertUser(db: Kysely<Database>, role: Role = 'MANAGER'): Promise<string> {
  const n = next();
  const row = await db
    .insertInto('users')
    .values({ username: `user.${n}`, full_name: `Test User ${n}`, password_hash: 'not-a-real-hash', role })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

export interface IngredientFixture {
  name?: string;
  unit?: Unit;
  active?: boolean;
  lowStockThreshold?: number | string;
  onHand?: number | string;
  reserved?: number | string;
}

/** Inserts an ingredient and its `inventory` row, as `POST /ingredients` does (database-schema.md §7). */
export async function insertIngredient(db: Kysely<Database>, fixture: IngredientFixture = {}): Promise<string> {
  const row = await db
    .insertInto('ingredients')
    .values({
      name: fixture.name ?? `Ingredient ${next()}`,
      unit: fixture.unit ?? 'g',
      low_stock_threshold: fixture.lowStockThreshold ?? 0,
      active: fixture.active ?? true,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await db
    .insertInto('inventory')
    .values({ ingredient_id: row.id, on_hand: fixture.onHand ?? 0, reserved: fixture.reserved ?? 0 })
    .execute();
  return row.id;
}

export async function insertMenuItem(
  db: Kysely<Database>,
  fixture: { name?: string; active?: boolean } = {},
): Promise<string> {
  const row = await db
    .insertInto('menu_items')
    .values({ name: fixture.name ?? `Menu item ${next()}`, price: '100.00', active: fixture.active ?? true })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

/** Inserts a PENDING order with one item that uses the given recipe version. Returns the order item id. */
export async function insertOrderItem(
  db: Kysely<Database>,
  menuItemId: string,
  recipeVersion: number,
  createdBy: string,
): Promise<string> {
  const order = await db
    .insertInto('orders')
    .values({ status: 'PENDING', total_price: '100.00', created_by: createdBy })
    .returning('id')
    .executeTakeFirstOrThrow();
  const item = await db
    .insertInto('order_items')
    .values({
      order_id: order.id,
      menu_item_id: menuItemId,
      recipe_version: recipeVersion,
      menu_item_name_snapshot: 'Snapshot',
      quantity: 1,
      unit_price: '100.00',
      line_no: 1,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return item.id;
}
