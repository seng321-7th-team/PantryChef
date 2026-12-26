import { sql, type Kysely } from 'kysely';

/**
 * S4-16 (#283): `USER_STATUS_CHANGED` joins the audit actions (contract 0.5.0, `AuditAction`).
 * `PUT /users/{userId}` writes it when a manager deactivates or reactivates a staff account.
 *
 * PostgreSQL cannot change a CHECK constraint in place, so up() drops `ck_audit_logs_action` and
 * adds it again with the new list, under the same name. The new list contains every earlier action,
 * so every existing row passes the check that ADD CONSTRAINT runs.
 *
 * up() runs the statements listed for this migration in docs/architecture/database-schema.md §5;
 * src/database/audit-logs-user-status-changed.migration.spec.ts fails if they drift apart. The
 * Kysely Migrator runs both directions inside one transaction, so a failed step leaves the table
 * as it was.
 */

const UP: readonly string[] = [
  `ALTER TABLE audit_logs DROP CONSTRAINT ck_audit_logs_action`,
  `ALTER TABLE audit_logs ADD CONSTRAINT ck_audit_logs_action CHECK (action IN (
        'ORDER_CANCELLED', 'ORDER_LATE_CANCELLED', 'STOCK_ADJUSTED', 'RECIPE_UPDATED',
        'USER_PERMISSIONS_CHANGED', 'USER_STATUS_CHANGED', 'INGREDIENT_DEACTIVATED', 'INGREDIENT_REACTIVATED'))`,
];

/**
 * Restores the list of the initial schema. Audit entries are never deleted, so down() fails, and
 * changes nothing, while a `USER_STATUS_CHANGED` entry exists.
 */
const DOWN: readonly string[] = [
  `ALTER TABLE audit_logs DROP CONSTRAINT ck_audit_logs_action`,
  `ALTER TABLE audit_logs ADD CONSTRAINT ck_audit_logs_action CHECK (action IN (
        'ORDER_CANCELLED', 'ORDER_LATE_CANCELLED', 'STOCK_ADJUSTED', 'RECIPE_UPDATED',
        'USER_PERMISSIONS_CHANGED', 'INGREDIENT_DEACTIVATED', 'INGREDIENT_REACTIVATED'))`,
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
