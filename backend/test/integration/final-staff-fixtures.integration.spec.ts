import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AuditService } from '../../src/audit/audit.service';
import { DatabaseService } from '../../src/database/database.service';
import { InventoryService } from '../../src/inventory/inventory.service';
import { RecipesService } from '../../src/catalog/recipes/recipes.service';
import { seedDemoData } from '../../src/seed/seed';
import {
  finalStaffDefinitions,
  prepareFinalStaffFixtures,
} from '../../src/seed/final-staff-fixtures';
import { startApi } from '../support/api-app';
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../support/test-database';

describeWithDatabase('Final staff administration fixtures', () => {
  jest.setTimeout(60_000);

  const password = 'final-staff-test-only';

  let database: TestDatabase;
  let app: NestExpressApplication;
  let ids: string[];

  beforeAll(async () => {
    database = await createTestDatabase('s4_staff');

    const service = new DatabaseService(database.db);
    const audit = new AuditService();

    await seedDemoData(
      database.db,
      new InventoryService(service, audit),
      new RecipesService(service, audit),
      password,
    );

    ids = await prepareFinalStaffFixtures(database.db, password, 'jury');
    app = await startApi(database.db);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    } else {
      await database?.destroy();
    }
  });

  function login(username: string) {
    return request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ username, password });
  }

  async function managerToken(): Promise<string> {
    const response = await login('demo_manager');
    expect(response.status).toBe(200);
    return (response.body as { accessToken: string }).accessToken;
  }

  function snapshot() {
    return database.db
      .selectFrom('users')
      .selectAll()
      .orderBy('username')
      .execute();
  }

  it('preserves the four existing demo accounts', async () => {
    const users = await snapshot();

    expect(users).toHaveLength(6);

    for (const username of [
      'demo_manager',
      'demo_chef',
      'demo_waiter',
      'demo_waiter_late_cancel',
    ]) {
      expect((await login(username)).status).toBe(200);
    }
  });

  it('provides active and inactive staff fixtures', async () => {
    const token = await managerToken();

    const response = await request(app.getHttpServer())
      .get('/v1/users?role=WAITER')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({
          id: ids[0],
          username: 's4_staff_active_waiter',
          role: 'WAITER',
          active: true,
          permissions: [],
        }),
        expect.objectContaining({
          id: ids[1],
          username: 's4_staff_inactive_waiter',
          role: 'WAITER',
          active: false,
          permissions: [],
        }),
      ]),
    });
  });

  it('allows active login and rejects inactive login', async () => {
    expect((await login('s4_staff_active_waiter')).status)
      .toBe(200);

    expect((await login('s4_staff_inactive_waiter')).status)
      .toBe(401);
  });

  it('preserves identities and hashes on repeated execution', async () => {
    const before = await snapshot();

    expect(
      await prepareFinalStaffFixtures(database.db, password, 'jury'),
    ).toEqual(ids);

    expect(await snapshot()).toEqual(before);
  });

  it('rejects a conflicting password without changing accounts', async () => {
    const before = await snapshot();

    await expect(
      prepareFinalStaffFixtures(database.db, 'different-password', 'jury'),
    ).rejects.toThrow('Staff fixture conflict');

    expect(await snapshot()).toEqual(before);
  });

  it('supports Manager activation and permission management', async () => {
    const token = await managerToken();
    const path = `/v1/users/${ids[1]}`;

    const update = (body: object) =>
      request(app.getHttpServer())
        .put(path)
        .set('Authorization', `Bearer ${token}`)
        .send(body);

    try {
      const activated = await update({
        active: true,
        permissions: ['ORDER_LATE_CANCEL'],
      });

      expect(activated.status).toBe(200);

      const response = await login('s4_staff_inactive_waiter');

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        user: {
          active: true,
          permissions: ['ORDER_LATE_CANCEL'],
        },
      });

      const before = await snapshot();

      await expect(
        prepareFinalStaffFixtures(database.db, password, 'jury'),
      ).rejects.toThrow('Staff fixture conflict');

      expect(await snapshot()).toEqual(before);
    } finally {
      const restored = await update({
        active: false,
        permissions: [],
      });

      expect(restored.status).toBe(200);
    }

    expect((await login('s4_staff_inactive_waiter')).status)
      .toBe(401);

    expect(
      await prepareFinalStaffFixtures(database.db, password, 'jury'),
    ).toEqual(ids);
  });


  it('limits filler definitions to the E2E environment', () => {
    expect(finalStaffDefinitions('jury')).toHaveLength(2);
    expect(finalStaffDefinitions('performance')).toHaveLength(2);

    const definitions = finalStaffDefinitions('e2e');
    expect(definitions).toHaveLength(27);

    const fillers = definitions.filter((definition) =>
      definition.username.startsWith('s4_staff_filler_'),
    );

    expect(fillers).toHaveLength(25);
    expect(new Set(fillers.map((item) => item.username)).size)
      .toBe(25);

    expect(fillers.filter((item) => item.role === 'WAITER'))
      .toHaveLength(10);
    expect(fillers.filter((item) => item.role === 'CHEF'))
      .toHaveLength(10);
    expect(fillers.filter((item) => item.role === 'MANAGER'))
      .toHaveLength(5);
    expect(fillers.filter((item) => item.active))
      .toHaveLength(10);
    expect(fillers.some((item) =>
      item.role === 'MANAGER' && item.active,
    )).toBe(false);
  });

  describe('E2E Staff pagination fixtures', () => {
    let e2eIds: string[];

    type StaffPage = {
      items: Array<{
        id: string;
        username: string;
        role: string;
        active: boolean;
        permissions: string[];
      }>;
      page: {
        number: number;
        size: number;
        totalItems: number;
        totalPages: number;
      };
    };

    async function listStaff(query: string): Promise<StaffPage> {
      const token = await managerToken();
      const response = await request(app.getHttpServer())
        .get(`/v1/users?${query}`)
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(200);
      return response.body as StaffPage;
    }

    beforeAll(async () => {
      e2eIds = await prepareFinalStaffFixtures(
        database.db,
        password,
        'e2e',
      );
    });

    it('creates 25 fillers without additional permissions', async () => {
      const result = await listStaff('page=1&size=100');

      expect(e2eIds).toHaveLength(27);
      expect(result.items).toHaveLength(31);

      const fillers = result.items.filter((item) =>
        item.username.startsWith('s4_staff_filler_'),
      );

      expect(fillers).toHaveLength(25);

      for (const filler of fillers) {
        expect(filler.permissions).toEqual([]);
        if (filler.role === 'MANAGER') {
          expect(filler.active).toBe(false);
        }
      }

      expect(result.items.filter((item) =>
        item.role === 'MANAGER' && item.active,
      )).toHaveLength(1);
    });

    it('supports two stable non-overlapping Staff pages', async () => {
      const first = await listStaff('page=1&size=20');
      const second = await listStaff('page=2&size=20');

      expect(first.page).toEqual({
        number: 1,
        size: 20,
        totalItems: 31,
        totalPages: 2,
      });

      expect(second.page).toEqual({
        number: 2,
        size: 20,
        totalItems: 31,
        totalPages: 2,
      });

      expect(first.items).toHaveLength(20);
      expect(second.items).toHaveLength(11);

      const combined = [...first.items, ...second.items];

      expect(new Set(combined.map((item) => item.id)).size)
        .toBe(31);

      const usernames = combined.map((item) => item.username);
      expect(usernames).toEqual([...usernames].sort());

      expect(await listStaff('page=1&size=20')).toEqual(first);
    });

    it('supports distinct role and active-status filters', async () => {
      const all = await listStaff('page=1&size=100');

      for (const role of ['WAITER', 'CHEF', 'MANAGER']) {
        const filtered = await listStaff(
          `page=1&size=100&role=${role}`,
        );

        const expected = all.items.filter((item) =>
          item.role === role,
        );

        expect(expected.length).toBeGreaterThan(0);
        expect(expected.length).toBeLessThan(31);
        expect(filtered.items).toEqual(expected);
        expect(filtered.page.totalItems).toBe(expected.length);
      }

      const active = await listStaff('page=1&size=100&active=true');
      const inactive = await listStaff('page=1&size=100&active=false');

      expect(active.items).toHaveLength(15);
      expect(inactive.items).toHaveLength(16);

      expect(active.items.every((item) => item.active)).toBe(true);
      expect(inactive.items.every((item) => !item.active)).toBe(true);

      const managers = await listStaff(
        'page=1&size=100&role=MANAGER&active=false',
      );

      expect(managers.items).toHaveLength(5);
      expect(managers.items.every((item) =>
        item.role === 'MANAGER' && !item.active,
      )).toBe(true);
    });

    it('preserves E2E identities and hashes on repeated execution', async () => {
      const before = await snapshot();

      expect(await prepareFinalStaffFixtures(
        database.db,
        password,
        'e2e',
      )).toEqual(e2eIds);

      expect(await snapshot()).toEqual(before);
    });

    it('rejects a conflicting filler and rolls back new accounts', async () => {
      const last = e2eIds[26];
      const first = e2eIds[2];

      const original = await snapshot();

      const firstAccount = original.find((item) => item.id === first);
      if (!firstAccount) {
        throw new Error('Expected first filler account.');
      }

      await database.db.deleteFrom('users')
        .where('id', '=', first)
        .execute();

      await database.db.updateTable('users')
        .set({ full_name: 'Conflicting filler' })
        .where('id', '=', last)
        .execute();

      try {
        const before = await snapshot();

        await expect(prepareFinalStaffFixtures(
          database.db,
          password,
          'e2e',
        )).rejects.toThrow('Staff fixture conflict');

        expect(await snapshot()).toEqual(before);
      } finally {
        await database.db.updateTable('users')
          .set({ full_name: 'Final Staff Filler 25' })
          .where('id', '=', last)
          .execute();

        await database.db.insertInto('users')
          .values(firstAccount)
          .execute();
      }

      expect(await snapshot()).toEqual(original);
    });
  });

});
