import type { CompiledQuery } from 'kysely';
import { kyselyReturning } from '../../test/support/fake-kysely';
import { DatabaseService } from '../database/database.service';
import type { Permission } from '../database/database.types';
import { normalizePermissions, UsersService } from './users.service';

const ROW = {
  id: '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01',
  username: 'waiter01',
  full_name: 'Demo Waiter',
  password_hash: '$scrypt$ln=15,r=8,p=3$salt$hash',
  role: 'WAITER',
  active: true,
  created_at: new Date('2026-11-01T09:00:00Z'),
};

function serviceReturning(rows: readonly unknown[]) {
  const queries: CompiledQuery[] = [];
  const db = kyselyReturning((query) => {
    queries.push(query);
    return rows;
  });
  return { service: new UsersService(new DatabaseService(db)), queries };
}

describe('UsersService', () => {
  describe('findByUsername', () => {
    it('matches the username exactly, as a bind parameter', async () => {
      const { service, queries } = serviceReturning([]);

      await expect(service.findByUsername('Waiter01 ')).resolves.toBeUndefined();

      expect(queries).toHaveLength(1);
      expect(queries[0].sql).toContain('from "users" left join "user_permissions"');
      expect(queries[0].sql).toContain('where "users"."username" = $1');
      expect(queries[0].parameters).toEqual(['Waiter01 ']);
    });

    it('returns the profile and, separately, the password hash', async () => {
      const { service } = serviceReturning([{ ...ROW, permission: null }]);

      await expect(service.findByUsername('waiter01')).resolves.toEqual({
        passwordHash: ROW.password_hash,
        profile: {
          id: ROW.id,
          username: 'waiter01',
          fullName: 'Demo Waiter',
          role: 'WAITER',
          permissions: [],
          active: true,
          createdAt: '2026-11-01T09:00:00.000Z',
        },
      });
    });

    it('collects the permissions of every joined row', async () => {
      const { service } = serviceReturning([
        { ...ROW, permission: 'ORDER_LATE_CANCEL' },
        { ...ROW, permission: 'ORDER_LATE_CANCEL' },
      ]);

      const account = await service.findByUsername('waiter01');
      expect(account?.profile.permissions).toEqual(['ORDER_LATE_CANCEL']);
    });
  });

  describe('findProfileById', () => {
    it('looks the user up by ID and never returns the password hash', async () => {
      const { service, queries } = serviceReturning([{ ...ROW, active: false, permission: null }]);

      const profile = await service.findProfileById(ROW.id);

      expect(queries[0].sql).toContain('where "users"."id" = $1');
      expect(queries[0].parameters).toEqual([ROW.id]);
      expect(profile).toMatchObject({ id: ROW.id, active: false });
      expect(profile).not.toHaveProperty('passwordHash');
      expect(JSON.stringify(profile)).not.toContain('scrypt');
    });

    it('returns undefined for an unknown ID', async () => {
      const { service } = serviceReturning([]);
      await expect(service.findProfileById(ROW.id)).resolves.toBeUndefined();
    });
  });

  describe('findAccessById (per-request account check)', () => {
    it('reads id, role, active and the permissions with one query by primary key, without name or password hash', async () => {
      const { service, queries } = serviceReturning([]);

      await service.findAccessById(ROW.id);

      expect(queries).toHaveLength(1);
      expect(queries[0].sql).toBe(
        'select "users"."id", "users"."role", "users"."active", "user_permissions"."permission" from "users" ' +
          'left join "user_permissions" on "user_permissions"."user_id" = "users"."id" where "users"."id" = $1',
      );
      expect(queries[0].parameters).toEqual([ROW.id]);
    });

    it('returns role, active and the permissions of every joined row, sorted and without duplicates', async () => {
      const { service } = serviceReturning([
        { id: ROW.id, role: 'WAITER', active: true, permission: 'ORDER_LATE_CANCEL' },
        { id: ROW.id, role: 'WAITER', active: true, permission: 'ORDER_LATE_CANCEL' },
      ]);

      await expect(service.findAccessById(ROW.id)).resolves.toEqual({
        id: ROW.id,
        role: 'WAITER',
        permissions: ['ORDER_LATE_CANCEL'],
        active: true,
      });
    });

    it('returns an inactive account as it is, with no permissions when none are joined', async () => {
      const { service } = serviceReturning([{ id: ROW.id, role: 'CHEF', active: false, permission: null }]);

      await expect(service.findAccessById(ROW.id)).resolves.toEqual({ id: ROW.id, role: 'CHEF', permissions: [], active: false });
    });

    it('returns undefined for an unknown ID', async () => {
      const { service } = serviceReturning([]);
      await expect(service.findAccessById(ROW.id)).resolves.toBeUndefined();
    });
  });
});

describe('UsersService.findSummaries', () => {
  const OTHER = { id: '9b2d7c10-4e5f-4a6b-8c7d-0e1f2a3b4c5d', username: 'chef01', full_name: 'Demo Chef' };

  function executorReturning(rows: readonly unknown[]) {
    const queries: CompiledQuery[] = [];
    const executor = kyselyReturning((query) => {
      queries.push(query);
      return rows;
    });
    // The service's own database is never used: the summaries come from the caller's executor.
    const unused = kyselyReturning(() => {
      throw new Error('findSummaries must use the executor it was given');
    });
    return { service: new UsersService(new DatabaseService(unused)), executor, queries };
  }

  it('reads every summary in one query on the given executor, keyed by ID', async () => {
    const { service, executor, queries } = executorReturning([
      { id: ROW.id, username: ROW.username, full_name: ROW.full_name },
      OTHER,
    ]);

    const summaries = await service.findSummaries(executor, [ROW.id, OTHER.id, ROW.id]);

    expect(queries).toHaveLength(1);
    expect(queries[0].sql).toBe(
      'select "users"."id", "users"."username", "users"."full_name" from "users" where "users"."id" in ($1, $2)',
    );
    expect(queries[0].parameters).toEqual([ROW.id, OTHER.id]);
    expect([...summaries.entries()]).toEqual([
      [ROW.id, { id: ROW.id, username: 'waiter01', fullName: 'Demo Waiter' }],
      [OTHER.id, { id: OTHER.id, username: 'chef01', fullName: 'Demo Chef' }],
    ]);
  });

  it('returns exactly the UserSummary fields, in the order of the contract schema', async () => {
    const { service, executor } = executorReturning([{ id: ROW.id, username: ROW.username, full_name: ROW.full_name }]);

    const summary = (await service.findSummaries(executor, [ROW.id])).get(ROW.id);

    expect(Object.keys(summary ?? {})).toEqual(['id', 'username', 'fullName']);
  });

  it('does not filter on the active flag, so former staff still appear in history', async () => {
    const { service, executor, queries } = executorReturning([]);

    await service.findSummaries(executor, [ROW.id]);

    expect(queries[0].sql).not.toContain('active');
  });

  it('leaves unknown IDs out of the map', async () => {
    const { service, executor } = executorReturning([]);

    const summaries = await service.findSummaries(executor, [ROW.id]);

    expect(summaries.size).toBe(0);
  });

  it('sends no query for an empty list', async () => {
    const { service, executor, queries } = executorReturning([]);

    const summaries = await service.findSummaries(executor, []);

    expect(summaries.size).toBe(0);
    expect(queries).toHaveLength(0);
  });
});

describe('normalizePermissions', () => {
  it('drops nulls and duplicates and sorts the rest', () => {
    expect(normalizePermissions([null, 'ORDER_LATE_CANCEL', 'ORDER_LATE_CANCEL'])).toEqual(['ORDER_LATE_CANCEL']);
    expect(normalizePermissions([null])).toEqual([]);
  });

  it('sorts two permissions by UTF-16 code unit, not by locale, so the stored and returned order never depends on the runtime locale (Sonar S2871, #292)', () => {
    // Only ORDER_LATE_CANCEL exists today, so a second value is forced through the type. In code
    // units 'S' (U+0053) comes before '_' (U+005F); locale-aware collation puts '_' first.
    const second = 'ORDERS_TEST_ONLY' as Permission;

    expect(normalizePermissions(['ORDER_LATE_CANCEL', null, second, 'ORDER_LATE_CANCEL'])).toEqual([second, 'ORDER_LATE_CANCEL']);
    // The pair tells the two orders apart: localeCompare would sort it the other way round.
    expect([second, 'ORDER_LATE_CANCEL'].sort((a, b) => a.localeCompare(b, 'en'))).toEqual(['ORDER_LATE_CANCEL', second]);
  });
});
