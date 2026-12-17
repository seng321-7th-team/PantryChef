import type { Kysely } from 'kysely';
import { hashPassword, verifyPassword } from '../auth/password-hash';
import type { Database } from '../database/database.types';

export const FINAL_STAFF_FIXTURES = [
  {
    username: 's4_staff_active_waiter',
    fullName: 'Final Staff Active Waiter',
    active: true,
  },
  {
    username: 's4_staff_inactive_waiter',
    fullName: 'Final Staff Inactive Waiter',
    active: false,
  },
] as const;

/**
 * Creates dedicated staff administration fixtures.
 * Existing accounts are validated rather than overwritten.
 * Invoke only within an isolated Final fixture environment.
 */
export async function prepareFinalStaffFixtures(
  db: Kysely<Database>,
  password: string,
): Promise<string[]> {
  if (!password) {
    throw new Error('A Final staff fixture password is required.');
  }

  return db.transaction().execute(async (trx) => {
    const ids: string[] = [];

    for (const definition of FINAL_STAFF_FIXTURES) {
      await trx
        .insertInto('users')
        .values({
          username: definition.username,
          full_name: definition.fullName,
          role: 'WAITER',
          active: definition.active,
          password_hash: await hashPassword(password),
        })
        .onConflict((conflict) =>
          conflict.column('username').doNothing(),
        )
        .execute();

      const account = await trx
        .selectFrom('users')
        .selectAll()
        .where('username', '=', definition.username)
        .executeTakeFirstOrThrow();

      const permissions = await trx
        .selectFrom('user_permissions')
        .select('permission')
        .where('user_id', '=', account.id)
        .execute();

      if (
        account.role !== 'WAITER' ||
        account.full_name !== definition.fullName ||
        account.active !== definition.active ||
        permissions.length !== 0 ||
        !(await verifyPassword(password, account.password_hash))
      ) {
        throw new Error(
          `Staff fixture conflict: ${definition.username}`,
        );
      }

      ids.push(account.id);
    }

    return ids;
  });
}
