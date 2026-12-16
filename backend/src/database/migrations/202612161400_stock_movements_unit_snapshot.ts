import { sql, type Kysely } from 'kysely';

/**
 * S4-31 (#272): `stock_movements.unit_snapshot`, the unit of the movement's quantities at the time
 * of the movement (contract 0.5.0, `StockMovement.unit`). An ingredient's unit can change while it
 * has no stock and no reservations, so the history needs its own copy, like
 * `reservations.unit_snapshot`.
 *
 * Rows that exist before this migration have no recorded unit. They get the unit the ingredient has
 * when the migration runs (compatibility note in the contract).
 *
 * up() runs the statements listed for this migration in docs/architecture/database-schema.md §5;
 * src/database/stock-movements-unit-snapshot.migration.spec.ts fails if they drift apart. The
 * Kysely Migrator runs both directions inside one transaction, so a failed step leaves the table
 * as it was.
 */

const UP: readonly string[] = [
  `ALTER TABLE stock_movements ADD COLUMN unit_snapshot text`,
  `UPDATE stock_movements
    SET unit_snapshot = ingredients.unit
    FROM ingredients
    WHERE ingredients.id = stock_movements.ingredient_id`,
  `ALTER TABLE stock_movements ALTER COLUMN unit_snapshot SET NOT NULL`,
  `ALTER TABLE stock_movements ADD CONSTRAINT ck_stock_movements_unit CHECK (unit_snapshot IN ('g', 'ml', 'piece'))`,
];

/** Removes the constraint and then the column, in the reverse order of up(). Keeps every row. */
const DOWN: readonly string[] = [
  `ALTER TABLE stock_movements DROP CONSTRAINT ck_stock_movements_unit`,
  `ALTER TABLE stock_movements DROP COLUMN unit_snapshot`,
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
