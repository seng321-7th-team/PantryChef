import type { Kysely, Transaction } from 'kysely';
import type { Database } from './database.types';
import { runInTransaction } from './transaction';

/**
 * Runs the queries of one read on a single snapshot (`REPEATABLE READ READ ONLY`), so the count
 * and the page of a list always agree.
 */
export function readSnapshot<T>(db: Kysely<Database>, work: (tx: Transaction<Database>) => Promise<T>): Promise<T> {
  return runInTransaction(db, work, { isolationLevel: 'repeatable read', readOnly: true });
}
