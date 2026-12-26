import type { CompiledQuery, Transaction } from 'kysely';
import type { RowsFor } from '../../test/support/fake-kysely';
import { recordingKysely } from '../../test/support/recording-kysely';
import type { AuditEntry } from '../audit/audit-entry';
import type { AuditService } from '../audit/audit.service';
import { ProblemException } from '../common/problem/problem-details';
import { DatabaseService } from '../database/database.service';
import type { Database, Permission, Role } from '../database/database.types';
import { StaffService } from './staff.service';
import { UsersService } from './users.service';

const WAITER_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01';
const CHEF_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a02';
const MANAGER_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a07';
const OTHER_MANAGER_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a08';
const CREATED_AT = new Date('2026-11-01T09:00:00Z');

function serviceWith(rowsFor: RowsFor) {
  const { db, driver } = recordingKysely(rowsFor);
  const database = new DatabaseService(db);
  const record = jest.fn<Promise<string>, [Transaction<Database>, AuditEntry]>().mockResolvedValue('audit-id');
  const audit = { record } as unknown as AuditService;
  return { service: new StaffService(database, new UsersService(database), audit), queries: driver.queries, driver, record };
}

/** The data statements, in order. */
function dataQueries(queries: CompiledQuery[]): CompiledQuery[] {
  return queries.filter((query) => /^(select|insert|update|delete)/.test(query.sql));
}

describe('StaffService', () => {
  describe('listUsers', () => {
    const rows: RowsFor = (query) => {
      if (query.sql.includes('count(*)')) {
        return [{ total: '3' }];
      }
      if (query.sql.startsWith('select "id", "username"')) {
        return [
          { id: CHEF_ID, username: 'chef01', full_name: 'Demo Chef', role: 'CHEF', active: false, created_at: CREATED_AT },
          { id: WAITER_ID, username: 'waiter01', full_name: 'Demo Waiter', role: 'WAITER', active: true, created_at: CREATED_AT },
        ];
      }
      if (query.sql.includes('from "user_permissions"')) {
        return [
          { user_id: WAITER_ID, permission: 'ORDER_LATE_CANCEL' },
          { user_id: WAITER_ID, permission: 'ORDER_LATE_CANCEL' },
        ];
      }
      return [];
    };

    it('counts, reads one page ordered by username and the permissions of that page only', async () => {
      const { service, queries } = serviceWith(rows);

      await service.listUsers({ page: 2, size: 2 });

      const [count, page, permissions] = dataQueries(queries);
      expect(count.sql).toBe('select count(*) as "total" from "users"');
      expect(page.sql).toBe(
        'select "id", "username", "full_name", "role", "active", "created_at" from "users" order by "username" limit $1 offset $2',
      );
      expect(page.parameters).toEqual([2, 2]);
      expect(permissions.sql).toBe('select "user_id", "permission" from "user_permissions" where "user_id" in ($1, $2)');
      expect(permissions.parameters).toEqual([CHEF_ID, WAITER_ID]);
      expect(dataQueries(queries)).toHaveLength(3);
    });

    it('never selects the password hash', async () => {
      const { service, queries } = serviceWith(rows);

      await service.listUsers({ page: 1, size: 20 });

      expect(queries.map((query) => query.sql).join('\n')).not.toContain('password');
    });

    it('reads on one REPEATABLE READ, READ ONLY snapshot', async () => {
      const { service, driver } = serviceWith(rows);

      await service.listUsers({ page: 1, size: 20 });

      expect(driver.transactions).toEqual([
        { settings: { isolationLevel: 'repeatable read', accessMode: 'read only' }, outcome: 'commit' },
      ]);
    });

    it('filters on role and active when they are given, as bind parameters', async () => {
      const { service, queries } = serviceWith(rows);

      await service.listUsers({ page: 1, size: 20, role: 'WAITER', active: false });

      const [count, page] = dataQueries(queries);
      expect(count.sql).toBe('select count(*) as "total" from "users" where "role" = $1 and "active" = $2');
      expect(count.parameters).toEqual(['WAITER', false]);
      expect(page.sql).toContain('where "role" = $1 and "active" = $2 order by "username"');
    });

    it('returns UserPage: User items with sorted, unique permissions and the page metadata', async () => {
      const { service } = serviceWith(rows);

      await expect(service.listUsers({ page: 1, size: 2 })).resolves.toEqual({
        items: [
          {
            id: CHEF_ID,
            username: 'chef01',
            fullName: 'Demo Chef',
            role: 'CHEF',
            permissions: [],
            active: false,
            createdAt: '2026-11-01T09:00:00.000Z',
          },
          {
            id: WAITER_ID,
            username: 'waiter01',
            fullName: 'Demo Waiter',
            role: 'WAITER',
            permissions: ['ORDER_LATE_CANCEL'],
            active: true,
            createdAt: '2026-11-01T09:00:00.000Z',
          },
        ],
        page: { number: 1, size: 2, totalItems: 3, totalPages: 2 },
      });
    });

    it('sends no permission query for an empty page', async () => {
      const { service, queries } = serviceWith((query) => (query.sql.includes('count(*)') ? [{ total: '0' }] : []));

      await expect(service.listUsers({ page: 3, size: 20 })).resolves.toEqual({
        items: [],
        page: { number: 3, size: 20, totalItems: 0, totalPages: 0 },
      });
      expect(queries.some((query) => query.sql.includes('user_permissions'))).toBe(false);
    });
  });

  describe('getUser', () => {
    it('returns the User profile, inactive accounts included', async () => {
      const { service } = serviceWith(() => [
        {
          id: WAITER_ID,
          username: 'waiter01',
          full_name: 'Demo Waiter',
          password_hash: '$scrypt$secret',
          role: 'WAITER',
          active: false,
          created_at: CREATED_AT,
          permission: null,
        },
      ]);

      const user = await service.getUser(WAITER_ID);

      expect(user).toEqual({
        id: WAITER_ID,
        username: 'waiter01',
        fullName: 'Demo Waiter',
        role: 'WAITER',
        permissions: [],
        active: false,
        createdAt: '2026-11-01T09:00:00.000Z',
      });
      expect(JSON.stringify(user)).not.toContain('scrypt');
    });

    it('throws 404 RESOURCE_NOT_FOUND for an unknown ID', async () => {
      const { service } = serviceWith(() => []);

      const error: unknown = await service.getUser(WAITER_ID).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ProblemException);
      expect((error as ProblemException).toProblem()).toEqual({
        type: '/problems/resource-not-found',
        title: 'Resource not found',
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: `User ${WAITER_ID} was not found.`,
      });
    });
  });
});

describe('StaffService.updateUser', () => {
  interface Target {
    id: string;
    role: Role;
    active: boolean;
    permissions?: Permission[];
  }

  /** Answers like PostgreSQL for one target account and the given active managers. */
  function database(target: Target | undefined, activeManagers: string[] = []): RowsFor {
    return (query) => {
      if (query.sql.startsWith('select "id", "username"') && query.sql.endsWith('for update')) {
        return target === undefined
          ? []
          : [{ id: target.id, username: 'user01', full_name: 'User One', role: target.role, active: target.active, created_at: CREATED_AT }];
      }
      if (query.sql.startsWith('select "permission" from "user_permissions"')) {
        return (target?.permissions ?? []).map((permission) => ({ permission }));
      }
      if (query.sql.startsWith('select "id" from "users" where "role"')) {
        return activeManagers.map((id) => ({ id }));
      }
      return [];
    };
  }

  const writes = (queries: CompiledQuery[]) => dataQueries(queries).filter((query) => !query.sql.startsWith('select'));

  async function problemOf(promise: Promise<unknown>) {
    const error: unknown = await promise.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProblemException);
    return (error as ProblemException).toProblem();
  }

  it('without active: false, locks only the target row, then reads its permissions, all in one read-write transaction', async () => {
    const { service, queries, driver } = serviceWith(database({ id: WAITER_ID, role: 'WAITER', active: true }));

    await service.updateUser(WAITER_ID, { active: true }, MANAGER_ID);

    const [lock, permissions] = dataQueries(queries);
    expect(lock.sql).toBe(
      'select "id", "username", "full_name", "role", "active", "created_at" from "users" where "id" = $1 for update',
    );
    expect(lock.parameters).toEqual([WAITER_ID]);
    expect(permissions.sql).toBe('select "permission" from "user_permissions" where "user_id" = $1');
    expect(driver.transactions).toEqual([{ settings: {}, outcome: 'commit' }]);
  });

  it('is 404 RESOURCE_NOT_FOUND for an unknown user and writes nothing', async () => {
    const { service, queries, record, driver } = serviceWith(database(undefined));

    const problem = await problemOf(service.updateUser(WAITER_ID, { active: false }, MANAGER_ID));

    expect(problem).toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND', detail: `User ${WAITER_ID} was not found.` });
    expect(writes(queries)).toEqual([]);
    expect(record).not.toHaveBeenCalled();
    expect(driver.transactions[0].outcome).toBe('rollback');
  });

  it.each<Role>(['CHEF', 'MANAGER'])('is 422 VALIDATION_FAILED on permissions when ORDER_LATE_CANCEL is sent for a %s', async (role) => {
    const { service, queries, record } = serviceWith(database({ id: CHEF_ID, role, active: true }));

    const problem = await problemOf(service.updateUser(CHEF_ID, { active: true, permissions: ['ORDER_LATE_CANCEL'] }, MANAGER_ID));

    expect(problem).toEqual({
      type: '/problems/validation-failed',
      title: 'Validation failed',
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'One or more fields are invalid.',
      errors: [{ field: 'permissions', message: 'ORDER_LATE_CANCEL can only be given to a WAITER.' }],
    });
    expect(writes(queries)).toEqual([]);
    expect(record).not.toHaveBeenCalled();
  });

  it('accepts permissions: [] for a chef as a request that changes nothing', async () => {
    const { service, queries, record } = serviceWith(database({ id: CHEF_ID, role: 'CHEF', active: true }));

    await expect(service.updateUser(CHEF_ID, { permissions: [] }, MANAGER_ID)).resolves.toMatchObject({ permissions: [] });
    expect(writes(queries)).toEqual([]);
    expect(record).not.toHaveBeenCalled();
  });

  it('is 409 CANNOT_DEACTIVATE_SELF when a manager sends active: false for their own account', async () => {
    const { service, queries, record } = serviceWith(database({ id: MANAGER_ID, role: 'MANAGER', active: true }, [MANAGER_ID, OTHER_MANAGER_ID]));

    const problem = await problemOf(service.updateUser(MANAGER_ID, { active: false }, MANAGER_ID));

    expect(problem).toEqual({
      type: '/problems/cannot-deactivate-self',
      title: 'Cannot deactivate own account',
      status: 409,
      code: 'CANNOT_DEACTIVATE_SELF',
      detail: 'A manager cannot deactivate their own account.',
    });
    expect(writes(queries)).toEqual([]);
    expect(record).not.toHaveBeenCalled();
  });

  it('lets a manager send active: true for their own account (nothing changes)', async () => {
    const { service, record } = serviceWith(database({ id: MANAGER_ID, role: 'MANAGER', active: true }));

    await expect(service.updateUser(MANAGER_ID, { active: true }, MANAGER_ID)).resolves.toMatchObject({ active: true });
    expect(record).not.toHaveBeenCalled();
  });

  it('is 409 LAST_ACTIVE_MANAGER when the target is the only active manager, after locking the active managers in id order', async () => {
    const { service, queries, record } = serviceWith(database({ id: OTHER_MANAGER_ID, role: 'MANAGER', active: true }, [OTHER_MANAGER_ID]));

    const problem = await problemOf(service.updateUser(OTHER_MANAGER_ID, { active: false }, MANAGER_ID));

    expect(problem).toEqual({
      type: '/problems/last-active-manager',
      title: 'Last active manager',
      status: 409,
      code: 'LAST_ACTIVE_MANAGER',
      detail: 'The last active manager cannot be deactivated.',
    });
    const [managers, target] = dataQueries(queries);
    expect(managers.sql).toBe('select "id" from "users" where "role" = $1 and "active" = $2 order by "id" for update');
    expect(managers.parameters).toEqual(['MANAGER', true]);
    expect(target.sql).toBe('select "id", "username", "full_name", "role", "active", "created_at" from "users" where "id" = $1 for update');
    expect(writes(queries)).toEqual([]);
    expect(record).not.toHaveBeenCalled();
  });

  it('deactivates a manager while another stays active, and audits USER_STATUS_CHANGED with the old and new value', async () => {
    const { service, queries, record } = serviceWith(database({ id: OTHER_MANAGER_ID, role: 'MANAGER', active: true }, [MANAGER_ID, OTHER_MANAGER_ID]));

    const user = await service.updateUser(OTHER_MANAGER_ID, { active: false }, MANAGER_ID);

    expect(user).toEqual({
      id: OTHER_MANAGER_ID,
      username: 'user01',
      fullName: 'User One',
      role: 'MANAGER',
      permissions: [],
      active: false,
      createdAt: '2026-11-01T09:00:00.000Z',
    });
    const [update] = writes(queries);
    expect(update.sql).toBe('update "users" set "active" = $1 where "id" = $2');
    expect(update.parameters).toEqual([false, OTHER_MANAGER_ID]);
    expect(record).toHaveBeenCalledTimes(1);
    expect(record.mock.calls[0][1]).toEqual({
      action: 'USER_STATUS_CHANGED',
      entityType: 'USER',
      entityId: OTHER_MANAGER_ID,
      actorId: MANAGER_ID,
      details: { previousActive: true, active: false },
    });
  });

  it.each<[string, Target, { active?: boolean; permissions?: Permission[] }]>([
    ['a waiter is deactivated', { id: WAITER_ID, role: 'WAITER', active: true }, { active: false }],
    ['a manager is deactivated', { id: OTHER_MANAGER_ID, role: 'MANAGER', active: true }, { active: false, permissions: [] }],
    ['the target does not exist', { id: '', role: 'WAITER', active: true }, { active: false }],
  ])('with active: false, locks the active managers in id order before the target, when %s', async (_name, target, input) => {
    const { service, queries } = serviceWith(database(target.id === '' ? undefined : target, [MANAGER_ID, OTHER_MANAGER_ID]));

    await service.updateUser(target.id === '' ? WAITER_ID : target.id, input, MANAGER_ID).catch(() => undefined);

    const [managers, lock] = dataQueries(queries);
    expect(managers.sql).toBe('select "id" from "users" where "role" = $1 and "active" = $2 order by "id" for update');
    expect(lock.sql).toBe('select "id", "username", "full_name", "role", "active", "created_at" from "users" where "id" = $1 for update');
  });

  it('does not lock the managers for a reactivation or a permission change', async () => {
    for (const [target, input] of [
      [{ id: OTHER_MANAGER_ID, role: 'MANAGER', active: false }, { active: true }],
      [{ id: WAITER_ID, role: 'WAITER', active: true }, { permissions: ['ORDER_LATE_CANCEL'] }],
    ] as const) {
      const { service, queries, record } = serviceWith(database(target));

      await service.updateUser(target.id, input, MANAGER_ID);

      expect(queries.some((query) => query.sql.includes('"role" = $1'))).toBe(false);
      expect(dataQueries(queries)[0].sql).toBe('select "id", "username", "full_name", "role", "active", "created_at" from "users" where "id" = $1 for update');
      expect(record).toHaveBeenCalledTimes(1);
    }
  });

  it('active: false for an account that is already inactive changes nothing: no write, no audit', async () => {
    const { service, queries, record } = serviceWith(database({ id: OTHER_MANAGER_ID, role: 'MANAGER', active: false }, []));

    await expect(service.updateUser(OTHER_MANAGER_ID, { active: false }, MANAGER_ID)).resolves.toMatchObject({ active: false });

    expect(dataQueries(queries)).toHaveLength(3);
    expect(writes(queries)).toEqual([]);
    expect(record).not.toHaveBeenCalled();
  });

  it('grants ORDER_LATE_CANCEL to a waiter: inserts the row and audits USER_PERMISSIONS_CHANGED', async () => {
    const { service, queries, record } = serviceWith(database({ id: WAITER_ID, role: 'WAITER', active: true }));

    const user = await service.updateUser(WAITER_ID, { permissions: ['ORDER_LATE_CANCEL'] }, MANAGER_ID);

    expect(user.permissions).toEqual(['ORDER_LATE_CANCEL']);
    const [insert] = writes(queries);
    expect(insert.sql).toBe('insert into "user_permissions" ("user_id", "permission") values ($1, $2)');
    expect(insert.parameters).toEqual([WAITER_ID, 'ORDER_LATE_CANCEL']);
    expect(record.mock.calls.map(([, entry]) => entry)).toEqual([
      {
        action: 'USER_PERMISSIONS_CHANGED',
        entityType: 'USER',
        entityId: WAITER_ID,
        actorId: MANAGER_ID,
        details: { previousPermissions: [], permissions: ['ORDER_LATE_CANCEL'] },
      },
    ]);
  });

  it('permissions: [] removes ORDER_LATE_CANCEL (the list replaces the set)', async () => {
    const { service, queries, record } = serviceWith(database({ id: WAITER_ID, role: 'WAITER', active: true, permissions: ['ORDER_LATE_CANCEL'] }));

    const user = await service.updateUser(WAITER_ID, { permissions: [] }, MANAGER_ID);

    expect(user.permissions).toEqual([]);
    const [remove] = writes(queries);
    expect(remove.sql).toBe('delete from "user_permissions" where "user_id" = $1 and "permission" in ($2)');
    expect(remove.parameters).toEqual([WAITER_ID, 'ORDER_LATE_CANCEL']);
    expect(record.mock.calls[0][1]).toMatchObject({
      action: 'USER_PERMISSIONS_CHANGED',
      details: { previousPermissions: ['ORDER_LATE_CANCEL'], permissions: [] },
    });
  });

  it('a change of both writes two audit entries: the status first, then the permissions', async () => {
    const { service, record } = serviceWith(database({ id: WAITER_ID, role: 'WAITER', active: false, permissions: ['ORDER_LATE_CANCEL'] }));

    const user = await service.updateUser(WAITER_ID, { active: true, permissions: [] }, MANAGER_ID);

    expect(user).toMatchObject({ active: true, permissions: [] });
    expect(record.mock.calls.map(([, entry]) => entry.action)).toEqual(['USER_STATUS_CHANGED', 'USER_PERMISSIONS_CHANGED']);
  });

  it('writes the audit entries in the transaction of the change', async () => {
    const { service, record } = serviceWith(database({ id: WAITER_ID, role: 'WAITER', active: true }));
    let auditTransaction: unknown;
    record.mockImplementation((tx) => {
      auditTransaction = tx;
      return Promise.resolve('audit-id');
    });

    await service.updateUser(WAITER_ID, { active: false }, MANAGER_ID);

    expect((auditTransaction as { isTransaction?: boolean }).isTransaction).toBe(true);
  });

  it('a request that changes nothing returns the current state and writes no row and no audit entry', async () => {
    const { service, queries, record } = serviceWith(database({ id: WAITER_ID, role: 'WAITER', active: true, permissions: ['ORDER_LATE_CANCEL'] }));

    const user = await service.updateUser(WAITER_ID, { active: true, permissions: ['ORDER_LATE_CANCEL'] }, MANAGER_ID);

    expect(user).toMatchObject({ id: WAITER_ID, active: true, permissions: ['ORDER_LATE_CANCEL'] });
    expect(writes(queries)).toEqual([]);
    expect(record).not.toHaveBeenCalled();
  });
});
