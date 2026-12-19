import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AuditService } from '../../src/audit/audit.service';
import { DatabaseService } from '../../src/database/database.service';
import { InventoryService } from '../../src/inventory/inventory.service';
import { RecipesService } from '../../src/catalog/recipes/recipes.service';
import { seedDemoData } from '../../src/seed/seed';
import { startApi } from '../support/api-app';
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../support/test-database';

describeWithDatabase('Final Sprint demo account authentication', () => {
  jest.setTimeout(60_000);

  const password = 'final-demo-auth-test-only';

  const accounts = [
    {
      username: 'demo_waiter',
      role: 'WAITER',
      permissions: [],
    },
    {
      username: 'demo_waiter_late_cancel',
      role: 'WAITER',
      permissions: ['ORDER_LATE_CANCEL'],
    },
    {
      username: 'demo_chef',
      role: 'CHEF',
      permissions: [],
    },
    {
      username: 'demo_manager',
      role: 'MANAGER',
      permissions: [],
    },
  ];

  let database: TestDatabase;
  let app: NestExpressApplication;
  let inventory: InventoryService;
  let recipes: RecipesService;

  beforeAll(async () => {
    database = await createTestDatabase('s4_demo_auth');

    const service = new DatabaseService(database.db);
    const audit = new AuditService();

    inventory = new InventoryService(service, audit);
    recipes = new RecipesService(service, audit);

    await seedDemoData(database.db, inventory, recipes, password);

    app = await startApi(database.db);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    } else {
      await database?.destroy();
    }
  });

  async function login(username: string, inputPassword = password) {
    return request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ username, password: inputPassword });
  }

  async function verifyAccount(account: (typeof accounts)[number]) {
    const response = await login(account.username);

    expect(response.status).toBe(200);

    expect(response.body).toMatchObject({
      tokenType: 'Bearer',
      user: {
        username: account.username,
        role: account.role,
        permissions: account.permissions,
        active: true,
      },
    });

    const body = response.body as {
      accessToken: string;
      user: {
        id: string;
      };
    };

    expect(typeof body.accessToken).toBe('string');
    expect(typeof body.user.id).toBe('string');

    const profile = await request(app.getHttpServer())
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${body.accessToken}`);

    expect(profile.status).toBe(200);

    expect(profile.body).toMatchObject({
      id: body.user.id,
      username: account.username,
      role: account.role,
      permissions: account.permissions,
      active: true,
    });
  }

  it.each(accounts)(
    'authenticates $username with the expected role and permissions',
    async (account) => {
      await verifyAccount(account);
    },
  );

  it('rejects an invalid demo account password', async () => {
    const response = await login(
      'demo_waiter',
      'incorrect-test-password',
    );

    expect(response.status).toBe(401);
    expect(response.body).not.toHaveProperty('accessToken');
  });

  it('preserves account identity and authentication after reseeding', async () => {
    const before = await database.db
      .selectFrom('users')
      .select(['id', 'username', 'password_hash'])
      .orderBy('username')
      .execute();

    await seedDemoData(
      database.db,
      inventory,
      recipes,
      'different-final-demo-test-only',
    );

    const after = await database.db
      .selectFrom('users')
      .select(['id', 'username', 'password_hash'])
      .orderBy('username')
      .execute();

    expect(after).toEqual(before);
    expect(after).toHaveLength(4);

    for (const account of accounts) {
      await verifyAccount(account);
    }

    const rejected = await login(
      'demo_waiter',
      'different-final-demo-test-only',
    );

    expect(rejected.status).toBe(401);
  });
});
