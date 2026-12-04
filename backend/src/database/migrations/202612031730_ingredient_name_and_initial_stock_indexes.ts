import { sql, type Kysely } from 'kysely';

/**
 * S3-15 follow-up (#143): the CR3-17 and CR3-25b decisions recorded in #158.
 *
 * - Ingredient names are unique regardless of letter case, inactive ingredients included. The
 *   exact-match constraint `uq_ingredients_name` is replaced by a unique index on `lower(name)`.
 *   The API stores names trimmed (#135), so the index does not trim.
 * - At most one `INITIAL_STOCK` adjustment per ingredient: a partial unique index on
 *   `stock_movements (ingredient_id)`. `ck_stock_movements_reason` allows a reason only on
 *   `ADJUSTMENT` rows, so the reason alone selects the rows.
 *
 * up() runs the statements listed for this migration in docs/architecture/database-schema.md §5;
 * src/database/ingredient-name-and-initial-stock-indexes.migration.spec.ts fails if they drift
 * apart. The Kysely Migrator runs both directions inside one transaction, so up() leaves the
 * initial schema unchanged when existing rows break a new rule (for example two names that differ
 * only in letter case).
 */

const UP: readonly string[] = [
  `ALTER TABLE ingredients DROP CONSTRAINT uq_ingredients_name`,
  `CREATE UNIQUE INDEX uq_ingredients_name_lower
    ON ingredients (lower(name))`,
  `CREATE UNIQUE INDEX uq_stock_movements_one_initial_stock
    ON stock_movements (ingredient_id) WHERE reason = 'INITIAL_STOCK'`,
];

/**
 * Back to the initial schema. Rows that pass the new indexes also pass the exact-match
 * constraint, so down() does not fail on existing data.
 */
const DOWN: readonly string[] = [
  `DROP INDEX uq_stock_movements_one_initial_stock`,
  `DROP INDEX uq_ingredients_name_lower`,
  `ALTER TABLE ingredients ADD CONSTRAINT uq_ingredients_name UNIQUE (name)`,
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
