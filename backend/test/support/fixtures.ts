import type { Kysely } from 'kysely';
import type { Database, Role } from '../../src/database/database.types';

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
