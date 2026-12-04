import type { CompiledQuery } from 'kysely';
import { kyselyReturning } from '../../test/support/fake-kysely';
import { DatabaseService } from '../database/database.service';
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
});

describe('normalizePermissions', () => {
  it('drops nulls and duplicates and sorts the rest', () => {
    expect(normalizePermissions([null, 'ORDER_LATE_CANCEL', 'ORDER_LATE_CANCEL'])).toEqual(['ORDER_LATE_CANCEL']);
    expect(normalizePermissions([null])).toEqual([]);
  });
});
