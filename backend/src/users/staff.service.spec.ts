import type { CompiledQuery } from 'kysely';
import type { RowsFor } from '../../test/support/fake-kysely';
import { recordingKysely } from '../../test/support/recording-kysely';
import { ProblemException } from '../common/problem/problem-details';
import { DatabaseService } from '../database/database.service';
import { StaffService } from './staff.service';
import { UsersService } from './users.service';

const WAITER_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01';
const CHEF_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a02';
const CREATED_AT = new Date('2026-11-01T09:00:00Z');

function serviceWith(rowsFor: RowsFor) {
  const { db, driver } = recordingKysely(rowsFor);
  const database = new DatabaseService(db);
  return { service: new StaffService(database, new UsersService(database)), queries: driver.queries, driver };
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
