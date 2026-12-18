import type { Kysely } from 'kysely';
import { hashPassword, verifyPassword } from '../auth/password-hash';
import type { Database } from '../database/database.types';

export type StaffFixtureEnvironment =
  'jury' | 'e2e' | 'performance';

type StaffFixtureRole = 'WAITER' | 'CHEF' | 'MANAGER';

interface StaffFixtureDefinition {
  username: string;
  fullName: string;
  role: StaffFixtureRole;
  active: boolean;
}

export const FINAL_STAFF_FIXTURES = [
  {
    username: 's4_staff_active_waiter',
    fullName: 'Final Staff Active Waiter',
    role: 'WAITER',
    active: true,
  },
  {
    username: 's4_staff_inactive_waiter',
    fullName: 'Final Staff Inactive Waiter',
    role: 'WAITER',
    active: false,
  },
] as const;

export const FINAL_E2E_STAFF_FILLERS:
  readonly StaffFixtureDefinition[] = Array.from(
    { length: 25 },
    (_, index) => {
      const number = String(index + 1).padStart(2, '0');
      const role: StaffFixtureRole =
        index < 10 ? 'WAITER' :
          index < 20 ? 'CHEF' : 'MANAGER';

      return {
        username: `s4_staff_filler_${number}`,
        fullName: `Final Staff Filler ${number}`,
        role,
        active: role !== 'MANAGER' && index % 2 === 0,
      };
    },
  );

export function finalStaffDefinitions(
  environment: StaffFixtureEnvironment,
): readonly StaffFixtureDefinition[] {
  return environment === 'e2e'
    ? [...FINAL_STAFF_FIXTURES, ...FINAL_E2E_STAFF_FILLERS]
    : FINAL_STAFF_FIXTURES;
}

/**
 * Creates dedicated staff administration fixtures.
 * Existing accounts are validated rather than overwritten.
 * Invoke only within an isolated Final fixture environment.
 */
export async function prepareFinalStaffFixtures(
  db: Kysely<Database>,
  password: string,
  environment: StaffFixtureEnvironment,
): Promise<string[]> {
  if (!password) {
    throw new Error('A Final staff fixture password is required.');
  }

  return db.transaction().execute(async (trx) => {
    const ids: string[] = [];

    for (const definition of finalStaffDefinitions(environment)) {
      await trx
        .insertInto('users')
        .values({
          username: definition.username,
          full_name: definition.fullName,
          role: definition.role,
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
        account.role !== definition.role ||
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
