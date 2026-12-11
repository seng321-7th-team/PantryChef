import { sql, type Kysely } from 'kysely';

/**
 * S3-16 (#145): `order_items.line_no`, the position of an item in the `POST /orders` request,
 * starting at 1. Orders return their items in this order (contract 0.4.0, `Order.items`).
 *
 * Rows that exist before this migration get `line_no` 1..n per order, in `id` order: the order in
 * which the order read endpoints returned them until now.
 *
 * up() runs the statements listed for this migration in docs/architecture/database-schema.md §5;
 * src/database/order-items-line-no.migration.spec.ts fails if they drift apart. The Kysely
 * Migrator runs both directions inside one transaction, so a failed up() leaves the table as it
 * was.
 */

const UP: readonly string[] = [
  `ALTER TABLE order_items ADD COLUMN line_no smallint`,
  `UPDATE order_items
    SET line_no = numbered.line_no
    FROM (SELECT id, row_number() OVER (PARTITION BY order_id ORDER BY id) AS line_no
          FROM order_items) AS numbered
    WHERE order_items.id = numbered.id`,
  `ALTER TABLE order_items ALTER COLUMN line_no SET NOT NULL`,
  `ALTER TABLE order_items ADD CONSTRAINT uq_order_items_order_id_line_no UNIQUE (order_id, line_no)`,
  `ALTER TABLE order_items ADD CONSTRAINT ck_order_items_line_no CHECK (line_no >= 1)`,
];

/** Removes the constraints and then the column, in the reverse order of up(). Keeps every row. */
const DOWN: readonly string[] = [
  `ALTER TABLE order_items DROP CONSTRAINT ck_order_items_line_no`,
  `ALTER TABLE order_items DROP CONSTRAINT uq_order_items_order_id_line_no`,
  `ALTER TABLE order_items DROP COLUMN line_no`,
];

// sql.raw() is safe here: every statement is a constant in this file, never request data.
async function run(db: Kysely<unknown>, statements: readonly string[]): Promise<void> {
  for (const statement of statements) {
    await sql.raw(statement).execute(db);
  }
}

export async function up(db: Kysely<unknown>): Promise<void> {
  await run(db, UP);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await run(db, DOWN);
}
