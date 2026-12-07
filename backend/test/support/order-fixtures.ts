import type { ModuleMetadata } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { Kysely, PostgresDialect, type Transaction } from 'kysely';
import { Pool } from 'pg';
import { KYSELY } from '../../src/database/database.constants';
import type { Database } from '../../src/database/database.types';
import { OrderCreationModule } from '../../src/orders/order-creation.module';
import { OrderCreationTestPortsModule } from './order-creation-ports';
import { TEST_DATABASE_URL } from './test-database';
import { testRunSchema } from './test-run';

/**
 * Helpers for the POST /orders tests on PostgreSQL (S3-16): seed data that test/support/fixtures.ts
 * does not cover (a menu item with a priced recipe), row counts of the tables an order writes, and
 * OrderCreationModule over a pool of its own.
 */

let counter = 0;

export interface RecipeLineFixture {
  ingredientId: string;
  /** Exact `numeric` text, for example `'0.1'`. */
  quantity: string;
}

export interface OrderableMenuItemFixture {
  name?: string;
  /** `numeric(12,2)` text. Default `'10.00'`. */
  price?: string;
  active?: boolean;
  /** The manager who wrote the recipe (`recipes.updated_by`). */
  updatedBy: string;
  /** Lines of recipe version 1, which is current. Without lines the menu item has no current recipe. */
  lines: RecipeLineFixture[];
}

/** Inserts a menu item and, when `lines` is not empty, recipe version 1 as its current recipe. */
export async function insertOrderableMenuItem(db: Kysely<Database>, fixture: OrderableMenuItemFixture): Promise<string> {
  counter += 1;
  const { id } = await db
    .insertInto('menu_items')
    .values({ name: fixture.name ?? `Dish ${counter}`, price: fixture.price ?? '10.00', active: fixture.active ?? true })
    .returning('id')
    .executeTakeFirstOrThrow();
  if (fixture.lines.length > 0) {
    await db.insertInto('recipes').values({ menu_item_id: id, version: 1, is_current: true, updated_by: fixture.updatedBy }).execute();
    await db
      .insertInto('recipe_lines')
      .values(fixture.lines.map((line) => ({ menu_item_id: id, recipe_version: 1, ingredient_id: line.ingredientId, quantity: line.quantity })))
      .execute();
  }
  return id;
}

/** Tables that order creation writes, and `inventory`, which it updates. */
export const ORDER_TABLES = [
  'orders',
  'order_items',
  'order_status_history',
  'reservations',
  'stock_movements',
  'idempotency_records',
] as const;

export type OrderTableCounts = Record<(typeof ORDER_TABLES)[number], number>;

/** Row counts of ORDER_TABLES. */
export async function orderTableCounts(db: Kysely<Database>): Promise<OrderTableCounts> {
  const counts = {} as OrderTableCounts;
  for (const table of ORDER_TABLES) {
    const { total } = await db
      .selectFrom(table)
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .executeTakeFirstOrThrow();
    counts[table] = Number(total);
  }
  return counts;
}

/** `on_hand`, `reserved` and `available` of one ingredient, as exact text. */
export function stockOf(db: Kysely<Database> | Transaction<Database>, ingredientId: string) {
  return db
    .selectFrom('inventory')
    .select(['on_hand', 'reserved', 'available'])
    .where('ingredient_id', '=', ingredientId)
    .executeTakeFirstOrThrow();
}

/**
 * Kysely over a pool of its own on the schema of `createTestDatabase(label)`. `applicationName`
 * names its connections in pg_stat_activity (`waitUntilLockWaiters`); `maxConnections` must be at
 * least the number of requests a test runs at once, or the pool, not PostgreSQL, makes them wait.
 */
export function apiKysely(label: string, options: { maxConnections: number; applicationName: string }): Kysely<Database> {
  const run = process.env.PANTRYCHEF_TEST_RUN;
  if (TEST_DATABASE_URL === undefined || run === undefined) {
    throw new Error('TEST_DATABASE_URL and PANTRYCHEF_TEST_RUN must be set (test/support/test-database.ts)');
  }
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    max: options.maxConnections,
    application_name: options.applicationName,
    options: `-c search_path=${testRunSchema(run, label)}`,
  });
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}

/**
 * OrderCreationModule over `db`, with the two ports that production does not bind yet bound by
 * OrderCreationTestPortsModule. `imports` adds other modules over the same `db`, for example
 * OrdersModule for the status changes (S3-17/S3-18). Closing the module also closes `db`
 * (DatabaseModule).
 */
export function compileOrderCreation(db: Kysely<Database>, imports: NonNullable<ModuleMetadata['imports']> = []): Promise<TestingModule> {
  return Test.createTestingModule({ imports: [OrderCreationModule, OrderCreationTestPortsModule, ...imports] })
    .overrideProvider(KYSELY)
    .useValue(db)
    .compile();
}
