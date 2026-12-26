import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Kysely } from 'kysely';
import request from 'supertest';
import type { Database, Role, Permission } from '../../src/database/database.types';
import type { Order } from '../../src/orders/order.types';
import { startApi } from '../support/api-app';
import { signTestToken } from '../support/auth-fixtures';
import {
  createFinalOrderFixture,
  type FinalOrderFixture,
  type FinalOrderScenario,
} from '../support/final-order-fixtures';
import { orderTableCounts, stockOf } from '../support/order-fixtures';
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../support/test-database';

describeWithDatabase('Final Sprint order scenario fixtures on PostgreSQL', () => {
  jest.setTimeout(60_000);

  async function withScenario(
    scenario: FinalOrderScenario,
    run: (
      db: Kysely<Database>,
      fixture: FinalOrderFixture,
      app: NestExpressApplication,
    ) => Promise<void>,
  ): Promise<void> {
    const database = await createTestDatabase(`s4_${scenario}`);
    let app: NestExpressApplication | undefined;

    try {
      const fixture = await createFinalOrderFixture(database.db, scenario);
      app = await startApi(database.db);
      await run(database.db, fixture, app);
    } finally {
      if (app) {
        await app.close();
      } else {
        await database.destroy();
      }
    }
  }

  async function authorization(
    id: string,
    role: Role,
    permissions: Permission[] = [],
  ): Promise<string> {
    return `Bearer ${await signTestToken({
      sub: id,
      role,
      permissions,
    })}`;
  }

  async function postOrder(
    app: NestExpressApplication,
    fixture: FinalOrderFixture,
    quantity = 1,
  ): Promise<request.Response> {
    return request(app.getHttpServer())
      .post('/v1/orders')
      .set('Authorization', await authorization(fixture.waiterId, 'WAITER'))
      .set('Idempotency-Key', fixture.idempotencyKey)
      .send({
        tableLabel: 'T7',
        items: [{ menuItemId: fixture.menuItemId, quantity }],
      });
  }

  async function patchStatus(
    app: NestExpressApplication,
    orderId: string,
    userId: string,
    role: Role,
    body: object,
    permissions: Permission[] = [],
  ): Promise<request.Response> {
    return request(app.getHttpServer())
      .patch(`/v1/orders/${orderId}/status`)
      .set('Authorization', await authorization(userId, role, permissions))
      .send(body);
  }

  async function expectStock(
    db: Kysely<Database>,
    ingredientId: string,
    onHand: number,
    reserved: number,
    available: number,
  ): Promise<void> {
    const stock = await stockOf(db, ingredientId);

    expect([
      Number(stock.on_hand),
      Number(stock.reserved),
      Number(stock.available),
    ]).toEqual([onHand, reserved, available]);
  }

  it('supports the complete order lifecycle with exact inventory changes', async () => {
    await withScenario('lifecycle', async (db, fixture, app) => {
      await expectStock(db, fixture.ingredientId, 1000, 0, 1000);

      const created = await postOrder(app, fixture);
      expect(created.status).toBe(201);

      const order = created.body as Order;
      expect(order.status).toBe('PENDING');

      await expectStock(db, fixture.ingredientId, 1000, 300, 700);

      const preparing = await patchStatus(
        app, order.id, fixture.chefId, 'CHEF',
        { status: 'PREPARING' },
      );

      expect(preparing.status).toBe(200);
      expect(preparing.body).toMatchObject({ status: 'PREPARING' });

      await expectStock(db, fixture.ingredientId, 700, 0, 700);

      const ready = await patchStatus(
        app, order.id, fixture.chefId, 'CHEF',
        { status: 'READY' },
      );

      expect(ready.status).toBe(200);
      expect(ready.body).toMatchObject({ status: 'READY' });

      await expectStock(db, fixture.ingredientId, 700, 0, 700);

      const counts = await orderTableCounts(db);

      await expect(
        createFinalOrderFixture(db, 'lifecycle'),
      ).rejects.toThrow('Scenario already initialized');

      await expectStock(db, fixture.ingredientId, 700, 0, 700);
      expect(await orderTableCounts(db)).toEqual(counts);

      expect(
        await db.selectFrom('users').selectAll().execute(),
      ).toHaveLength(4);

      expect(
        await db.selectFrom('ingredients').selectAll().execute(),
      ).toHaveLength(1);

      expect(
        await db.selectFrom('menu_items').selectAll().execute(),
      ).toHaveLength(1);

      expect(
        await db.selectFrom('recipes').selectAll().execute(),
      ).toHaveLength(1);
    });
  });

  it('supports pending cancellation without physical stock loss', async () => {
    await withScenario('pending_cancel', async (db, fixture, app) => {
      const created = await postOrder(app, fixture);
      expect(created.status).toBe(201);

      const order = created.body as Order;

      await expectStock(db, fixture.ingredientId, 1000, 300, 700);

      const cancelled = await patchStatus(
        app, order.id, fixture.waiterId, 'WAITER',
        { status: 'CANCELLED', reason: 'Customer left' },
      );

      expect(cancelled.status).toBe(200);
      expect(cancelled.body).toMatchObject({
        status: 'CANCELLED',
        cancellation: {
          previousStatus: 'PENDING',
          late: false,
        },
      });

      await expectStock(db, fixture.ingredientId, 1000, 0, 1000);
    });
  });

  it('supports authorized late cancellation without restoring consumed stock', async () => {
    await withScenario('late_cancel', async (db, fixture, app) => {
      const created = await postOrder(app, fixture);
      expect(created.status).toBe(201);

      const order = created.body as Order;

      const preparing = await patchStatus(
        app, order.id, fixture.chefId, 'CHEF',
        { status: 'PREPARING' },
      );

      expect(preparing.status).toBe(200);

      await expectStock(db, fixture.ingredientId, 700, 0, 700);

      const forbidden = await patchStatus(
        app, order.id, fixture.waiterId, 'WAITER',
        { status: 'CANCELLED', reason: 'Customer left' },
      );

      expect(forbidden.status).toBe(403);
      expect(forbidden.body).toMatchObject({
        code: 'LATE_CANCEL_NOT_PERMITTED',
      });

      const permissions = await db
        .selectFrom('user_permissions')
        .select('permission')
        .where('user_id', '=', fixture.lateCancelWaiterId)
        .execute();

      const cancelled = await patchStatus(
        app, order.id, fixture.lateCancelWaiterId, 'WAITER',
        { status: 'CANCELLED', reason: 'Customer left' },
        permissions.map((row) => row.permission),
      );

      expect(cancelled.status).toBe(200);
      expect(cancelled.body).toMatchObject({
        status: 'CANCELLED',
        cancellation: {
          previousStatus: 'PREPARING',
          late: true,
        },
      });

      await expectStock(db, fixture.ingredientId, 700, 0, 700);
    });
  });

  it('supports identical retries and rejects changed payload reuse', async () => {
    await withScenario('idempotency', async (db, fixture, app) => {
      const first = await postOrder(app, fixture);
      expect(first.status).toBe(201);

      const counts = await orderTableCounts(db);

      const repeated = await postOrder(app, fixture);
      expect(repeated.status).toBe(201);
      expect(repeated.headers['idempotent-replayed']).toBe('true');
      expect(repeated.body).toEqual(first.body);

      const changed = await postOrder(app, fixture, 2);
      expect(changed.status).toBe(422);
      expect(changed.body).toMatchObject({
        code: 'IDEMPOTENCY_KEY_REUSED',
      });

      expect(await orderTableCounts(db)).toEqual(counts);
      await expectStock(db, fixture.ingredientId, 1000, 300, 700);
    });
  });

  it('rejects fixture initialization in an unrelated test schema', async () => {
    const database: TestDatabase = await createTestDatabase('s4_wrong_scope');

    try {
      await expect(
        createFinalOrderFixture(database.db, 'lifecycle'),
      ).rejects.toThrow('Unexpected Final order fixture schema');

      expect(
        await database.db.selectFrom('ingredients').selectAll().execute(),
      ).toHaveLength(0);

      expect(
        await database.db.selectFrom('users').selectAll().execute(),
      ).toHaveLength(0);
    } finally {
      await database.destroy();
    }
  });
});
