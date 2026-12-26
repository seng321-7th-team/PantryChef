import { sql, type Kysely } from 'kysely';

/**
 * Runs the statements of a migration one after the other. Only for constant SQL written in the
 * migration file, never for request data: sql.raw() does not escape anything.
 */
export async function runStatements(db: Kysely<unknown>, statements: readonly string[]): Promise<void> {
  for (const statement of statements) {
    await sql.raw(statement).execute(db);
  }
}
