import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AuditService } from '../../src/audit/audit.service';
import { DatabaseService } from '../../src/database/database.service';
import { InventoryService } from '../../src/inventory/inventory.service';
import { RecipesService } from '../../src/catalog/recipes/recipes.service';
import { seedDemoData } from '../../src/seed/seed';
import {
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

    ids = await prepareFinalStaffFixtures(database.db, password);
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
      await prepareFinalStaffFixtures(database.db, password),
    ).toEqual(ids);

    expect(await snapshot()).toEqual(before);
  });

  it('rejects a conflicting password without changing accounts', async () => {
    const before = await snapshot();

    await expect(
      prepareFinalStaffFixtures(database.db, 'different-password'),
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
        prepareFinalStaffFixtures(database.db, password),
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
      await prepareFinalStaffFixtures(database.db, password),
    ).toEqual(ids);
  });
});
