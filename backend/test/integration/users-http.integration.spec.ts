import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Kysely } from 'kysely';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { Database, Permission, Role } from '../../src/database/database.types';
import type { Order } from '../../src/orders/order.types';
import { StaffService } from '../../src/users/staff.service';
import type { UserProfile } from '../../src/users/users.service';
import { startApi } from '../support/api-app';
import { signTestToken } from '../support/auth-fixtures';
import { problemSchemaViolations, userPageSchemaViolations, userSchemaViolations } from '../support/contract-shapes';
import { insertIngredient } from '../support/fixtures';
import { insertOrderableMenuItem } from '../support/order-fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

/**
 * The `/users` operations of contract 0.5.0 (S4-16, #283) end to end on a real PostgreSQL server:
 * real HTTP requests through AppModule (global JwtAuthGuard with the per-request account check,
 * RolesGuard, validation pipe, Problem Details filter).
 */

/** Stored as every account's password hash, so a test can see that it never leaves the server. */
const HASH_MARKER = '$scrypt$ln=10,r=1,p=1$HASHMARKERSALTxxxxxxxxx$HASHMARKERKEY';
const PROBLEM_JSON = /^application\/problem\+json/;

describeWithDatabase('/v1/users on PostgreSQL (HTTP)', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let db: Kysely<Database>;
  let app: NestExpressApplication;
  let server: App;
  /** Account IDs by username. */
  const ids: Record<string, string> = {};

  async function insertAccount(username: string, role: Role, { active = true, lateCancel = false } = {}): Promise<string> {
    const { id } = await db
      .insertInto('users')
      .values({ username, full_name: `Full ${username}`, password_hash: HASH_MARKER, role, active })
      .returning('id')
      .executeTakeFirstOrThrow();
    if (lateCancel) {
      await db.insertInto('user_permissions').values({ user_id: id, permission: 'ORDER_LATE_CANCEL' }).execute();
    }
    ids[username] = id;
    return id;
  }

  async function bearer(username: string): Promise<string> {
    const row = await db.selectFrom('users').select('role').where('id', '=', ids[username]).executeTakeFirstOrThrow();
    return `Bearer ${await signTestToken({ sub: ids[username], role: row.role, permissions: [] })}`;
  }

  async function get(path: string, as = 'anna.manager'): Promise<request.Response> {
    return request(server).get(`/v1${path}`).set('Authorization', await bearer(as));
  }

  beforeAll(async () => {
    database = await createTestDatabase('users_http');
    db = database.db;
    app = await startApi(db);
    server = app.getHttpServer();
    // Inserted out of username order, so the list order is the server's.
    await insertAccount('deniz.waiter', 'WAITER');
    await insertAccount('anna.manager', 'MANAGER');
    await insertAccount('cem.waiter', 'WAITER', { lateCancel: true });
    await insertAccount('bora.chef', 'CHEF', { active: false });
    await insertAccount('emre.manager', 'MANAGER');
    await insertAccount('fatma.chef', 'CHEF');
  });

  // Closing the application also closes the pool (DatabaseModule).
  afterAll(() => app?.close());

  describe('GET /v1/users', () => {
    it('returns 200 and a UserPage of every account, inactive ones included, ordered by username', async () => {
      const response = await get('/users');

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/^application\/json/);
      expect(userPageSchemaViolations(response.body)).toEqual([]);
      const body = response.body as { items: UserProfile[]; page: object };
      expect(body.page).toEqual({ number: 1, size: 20, totalItems: 6, totalPages: 1 });
      expect(body.items.map((user) => user.username)).toEqual([
        'anna.manager',
        'bora.chef',
        'cem.waiter',
        'deniz.waiter',
        'emre.manager',
        'fatma.chef',
      ]);
      expect(body.items[1]).toEqual({
        id: ids['bora.chef'],
        username: 'bora.chef',
        fullName: 'Full bora.chef',
        role: 'CHEF',
        permissions: [],
        active: false,
        createdAt: expect.stringMatching(/Z$/) as unknown,
      });
      expect(body.items[2]).toMatchObject({ username: 'cem.waiter', permissions: ['ORDER_LATE_CANCEL'] });
      for (const user of body.items) {
        expect(userSchemaViolations(user)).toEqual([]);
      }
    });

    it('never returns the password hash', async () => {
      const response = await get('/users');

      expect(response.text).not.toContain('HASHMARKER');
      expect(response.text).not.toMatch(/password|scrypt/i);
    });

    it('pages with page and size: totalItems and totalPages follow the filter, a page past the end is empty', async () => {
      const second = await get('/users?page=2&size=2');
      const past = await get('/users?page=4&size=2');

      expect(second.status).toBe(200);
      expect((second.body as { items: UserProfile[] }).items.map((user) => user.username)).toEqual(['cem.waiter', 'deniz.waiter']);
      expect((second.body as { page: object }).page).toEqual({ number: 2, size: 2, totalItems: 6, totalPages: 3 });
      expect(past.body).toEqual({ items: [], page: { number: 4, size: 2, totalItems: 6, totalPages: 3 } });
    });

    it('filters by role and by active flag, alone and together', async () => {
      const usernames = async (path: string) => ((await get(path)).body as { items: UserProfile[] }).items.map((user) => user.username);

      expect(await usernames('/users?role=WAITER')).toEqual(['cem.waiter', 'deniz.waiter']);
      expect(await usernames('/users?active=false')).toEqual(['bora.chef']);
      expect(await usernames('/users?role=CHEF&active=true')).toEqual(['fatma.chef']);
      expect(((await get('/users?role=MANAGER&size=1')).body as { page: object }).page).toEqual({
        number: 1,
        size: 1,
        totalItems: 2,
        totalPages: 2,
      });
    });

    it('returns 400 VALIDATION_FAILED for an invalid parameter', async () => {
      const response = await get('/users?role=ADMIN');

      expect(response.status).toBe(400);
      expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
      expect(problemSchemaViolations(response.body)).toEqual([]);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ field: 'role' }] });
    });
  });

  describe('GET /v1/users/{userId}', () => {
    it('returns 200 and the User, the same as in the list', async () => {
      const list = ((await get('/users?role=WAITER')).body as { items: UserProfile[] }).items;

      const response = await get(`/users/${ids['cem.waiter']}`);

      expect(response.status).toBe(200);
      expect(userSchemaViolations(response.body)).toEqual([]);
      expect(response.body).toEqual(list.find((user) => user.username === 'cem.waiter'));
      expect(response.text).not.toContain('HASHMARKER');
    });

    it('returns an inactive account too', async () => {
      const response = await get(`/users/${ids['bora.chef']}`);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ username: 'bora.chef', active: false });
    });

    it('returns 404 RESOURCE_NOT_FOUND for an ID without an account', async () => {
      const missing = '0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b';

      const response = await get(`/users/${missing}`);

      expect(response.status).toBe(404);
      expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
      expect(problemSchemaViolations(response.body)).toEqual([]);
      expect(response.body).toMatchObject({ code: 'RESOURCE_NOT_FOUND', instance: `/v1/users/${missing}` });
    });

    it('returns 400 VALIDATION_FAILED for a userId that is not a UUID', async () => {
      const response = await get('/users/anna.manager');

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ field: 'userId' }] });
    });
  });

  describe('authorization', () => {
    it.each(['/users', '/users/{waiter}'])('GET %s is 403 FORBIDDEN for a WAITER and a CHEF', async (template) => {
      const path = template.replace('{waiter}', ids['deniz.waiter']);
      for (const as of ['deniz.waiter', 'fatma.chef']) {
        const response = await get(path, as);
        expect(response.status).toBe(403);
        expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
        expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
      }
    });

    it.each(['/users', '/users/{waiter}'])('GET %s is 401 UNAUTHENTICATED without a token', async (template) => {
      const response = await request(server).get(`/v1${template.replace('{waiter}', ids['deniz.waiter'])}`);

      expect(response.status).toBe(401);
      expect(response.headers['www-authenticate']).toBe('Bearer');
      expect(response.body).toMatchObject({ code: 'UNAUTHENTICATED' });
    });
  });

  describe('PUT /v1/users/{userId}', () => {
    let accounts = 0;

    /** A fresh account for one test, so the tests do not depend on each other. */
    async function freshAccount(role: Role, options: { active?: boolean; lateCancel?: boolean } = {}): Promise<string> {
      accounts += 1;
      return insertAccount(`put.${role.toLowerCase()}.${accounts}`, role, options);
    }

    function usernameOf(id: string): string {
      const entry = Object.entries(ids).find(([, value]) => value === id);
      if (entry === undefined) {
        throw new Error(`no account ${id}`);
      }
      return entry[0];
    }

    async function put(userId: string, body: unknown, as = 'anna.manager'): Promise<request.Response> {
      return request(server).put(`/v1/users/${userId}`).set('Authorization', await bearer(as)).send(body as object);
    }

    async function stored(id: string): Promise<{ role: Role; active: boolean; permissions: Permission[] }> {
      const user = await db.selectFrom('users').select(['role', 'active']).where('id', '=', id).executeTakeFirstOrThrow();
      const permissions = await db.selectFrom('user_permissions').select('permission').where('user_id', '=', id).execute();
      return { ...user, permissions: permissions.map((row) => row.permission) };
    }

    function auditOf(id: string) {
      return db
        .selectFrom('audit_logs')
        .select(['action', 'actor_id', 'entity_type', 'entity_id', 'previous_status', 'reason', 'details', 'occurred_at'])
        .where('entity_id', '=', id)
        .orderBy('occurred_at')
        .orderBy('action', 'desc')
        .execute();
    }

    function expectUnchangedProblem(response: request.Response, status: number, code: string, userId: string): void {
      expect(response.status).toBe(status);
      expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
      expect(problemSchemaViolations(response.body)).toEqual([]);
      expect(response.body).toMatchObject({ status, code, instance: `/v1/users/${userId}` });
    }

    it('deactivates a waiter: 200 with the User, the row is kept and USER_STATUS_CHANGED is audited with the old and new value', async () => {
      const waiter = await freshAccount('WAITER');
      const usersBefore = await db.selectFrom('users').select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();

      const response = await put(waiter, { active: false });

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/^application\/json/);
      expect(userSchemaViolations(response.body)).toEqual([]);
      expect(response.body).toMatchObject({ id: waiter, role: 'WAITER', active: false, permissions: [] });
      expect(response.body).toEqual((await get(`/users/${waiter}`)).body);
      expect(response.text).not.toContain('HASHMARKER');
      expect(await stored(waiter)).toEqual({ role: 'WAITER', active: false, permissions: [] });
      const usersAfter = await db.selectFrom('users').select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
      expect(usersAfter.n).toBe(usersBefore.n);
      expect(await auditOf(waiter)).toEqual([
        {
          action: 'USER_STATUS_CHANGED',
          actor_id: ids['anna.manager'],
          entity_type: 'USER',
          entity_id: waiter,
          previous_status: null,
          reason: null,
          details: { previousActive: true, active: false },
          occurred_at: expect.any(Date) as unknown,
        },
      ]);
    });

    it('reactivates an account with active: true and audits the change back', async () => {
      const chef = await freshAccount('CHEF', { active: false });

      const response = await put(chef, { active: true });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ active: true });
      expect((await auditOf(chef)).map((entry) => [entry.action, entry.details])).toEqual([
        ['USER_STATUS_CHANGED', { previousActive: false, active: true }],
      ]);
    });

    it('a deactivated account is signed out at once: its token gets 401, and works again after reactivation', async () => {
      const waiter = await freshAccount('WAITER');
      const token = await bearer(usernameOf(waiter));
      await request(server).get('/v1/ingredients').set('Authorization', token).expect(200);

      expect((await put(waiter, { active: false })).status).toBe(200);
      const rejected = await request(server).get('/v1/ingredients').set('Authorization', token);
      expect(rejected.status).toBe(401);
      expect(rejected.body).toMatchObject({ code: 'UNAUTHENTICATED' });

      expect((await put(waiter, { active: true })).status).toBe(200);
      await request(server).get('/v1/ingredients').set('Authorization', token).expect(200);
    });

    it('grants ORDER_LATE_CANCEL to a waiter and removes it with permissions: [], each audited as USER_PERMISSIONS_CHANGED', async () => {
      const waiter = await freshAccount('WAITER');

      const granted = await put(waiter, { permissions: ['ORDER_LATE_CANCEL'] });
      expect(granted.status).toBe(200);
      expect(granted.body).toMatchObject({ permissions: ['ORDER_LATE_CANCEL'], active: true });
      expect(await stored(waiter)).toEqual({ role: 'WAITER', active: true, permissions: ['ORDER_LATE_CANCEL'] });

      const removed = await put(waiter, { permissions: [] });
      expect(removed.status).toBe(200);
      expect(removed.body).toMatchObject({ permissions: [] });
      expect(await stored(waiter)).toEqual({ role: 'WAITER', active: true, permissions: [] });

      expect((await auditOf(waiter)).map((entry) => [entry.action, entry.actor_id, entry.details])).toEqual([
        ['USER_PERMISSIONS_CHANGED', ids['anna.manager'], { previousPermissions: [], permissions: ['ORDER_LATE_CANCEL'] }],
        ['USER_PERMISSIONS_CHANGED', ids['anna.manager'], { previousPermissions: ['ORDER_LATE_CANCEL'], permissions: [] }],
      ]);
    });

    it('a change of both writes two entries in the same transaction, and GET /audit-logs lists them', async () => {
      const waiter = await freshAccount('WAITER', { lateCancel: true });

      const response = await put(waiter, { active: false, permissions: [] }, 'emre.manager');

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ active: false, permissions: [] });
      const entries = await auditOf(waiter);
      expect(entries.map((entry) => [entry.action, entry.actor_id, entry.details])).toEqual([
        ['USER_STATUS_CHANGED', ids['emre.manager'], { previousActive: true, active: false }],
        ['USER_PERMISSIONS_CHANGED', ids['emre.manager'], { previousPermissions: ['ORDER_LATE_CANCEL'], permissions: [] }],
      ]);
      expect(entries[0].occurred_at).toEqual(entries[1].occurred_at);

      const logs = await get(`/audit-logs?action=USER_STATUS_CHANGED&entityId=${waiter}`);
      expect(logs.status).toBe(200);
      expect((logs.body as { items: unknown[] }).items).toEqual([
        expect.objectContaining({
          action: 'USER_STATUS_CHANGED',
          entityType: 'USER',
          entityId: waiter,
          actor: { id: ids['emre.manager'], username: 'emre.manager', fullName: 'Full emre.manager' },
          details: { previousActive: true, active: false },
        }),
      ]);
    });

    it.each([
      ['the same active flag', { active: true }],
      ['the same permissions', { permissions: ['ORDER_LATE_CANCEL'] }],
      ['both unchanged', { active: true, permissions: ['ORDER_LATE_CANCEL'] }],
    ])('a request with %s returns 200 with the current state and writes no audit entry', async (_name, body) => {
      const waiter = await freshAccount('WAITER', { lateCancel: true });

      const response = await put(waiter, body);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ id: waiter, active: true, permissions: ['ORDER_LATE_CANCEL'] });
      expect(await auditOf(waiter)).toEqual([]);
    });

    it('active: false for an account that is already inactive is a request that changes nothing', async () => {
      const chef = await freshAccount('CHEF', { active: false });

      const response = await put(chef, { active: false });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ active: false });
      expect(await auditOf(chef)).toEqual([]);
    });

    it.each<Role>(['CHEF', 'MANAGER'])('ORDER_LATE_CANCEL for a %s is 422 VALIDATION_FAILED on permissions; nothing is changed', async (role) => {
      const target = await freshAccount(role);

      const response = await put(target, { active: false, permissions: ['ORDER_LATE_CANCEL'] });

      expectUnchangedProblem(response, 422, 'VALIDATION_FAILED', target);
      expect(response.body).toMatchObject({
        type: '/problems/validation-failed',
        title: 'Validation failed',
        detail: 'One or more fields are invalid.',
        errors: [{ field: 'permissions', message: 'ORDER_LATE_CANCEL can only be given to a WAITER.' }],
      });
      expect(await stored(target)).toEqual({ role, active: true, permissions: [] });
      expect(await auditOf(target)).toEqual([]);
    });

    it('a manager deactivating their own account is 409 CANNOT_DEACTIVATE_SELF; nothing is changed', async () => {
      const response = await put(ids['anna.manager'], { active: false }, 'anna.manager');

      expectUnchangedProblem(response, 409, 'CANNOT_DEACTIVATE_SELF', ids['anna.manager']);
      expect(response.body).toMatchObject({
        type: '/problems/cannot-deactivate-self',
        title: 'Cannot deactivate own account',
        detail: 'A manager cannot deactivate their own account.',
      });
      expect(await stored(ids['anna.manager'])).toMatchObject({ active: true });
      expect(await auditOf(ids['anna.manager'])).toEqual([]);
    });

    it('a manager can deactivate another manager while one stays active', async () => {
      const other = await freshAccount('MANAGER');

      const response = await put(other, { active: false });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ role: 'MANAGER', active: false });
    });

    it('the last active manager cannot be deactivated: 409 LAST_ACTIVE_MANAGER, nothing is changed (service on PostgreSQL)', async () => {
      // Over HTTP the caller is itself an active manager, so another one always remains unless two
      // requests race (users-concurrency.integration.spec.ts). Here only one manager is active and
      // the actor is a waiter, which the controller's @Roles would not let through.
      const staff = app.get(StaffService);
      const target = ids['anna.manager'];
      const others = await db
        .selectFrom('users')
        .select('id')
        .where('role', '=', 'MANAGER')
        .where('active', '=', true)
        .where('id', '!=', target)
        .execute();
      // Test data only: the other managers are made inactive directly, then restored.
      await db.updateTable('users').set({ active: false }).where('id', 'in', others.map((row) => row.id)).execute();
      try {
        const error: unknown = await staff.updateUser(target, { active: false }, ids['deniz.waiter']).catch((e: unknown) => e);

        expect(error).toMatchObject({ code: 'LAST_ACTIVE_MANAGER' });
        expect((error as { toProblem(): object }).toProblem()).toEqual({
          type: '/problems/last-active-manager',
          title: 'Last active manager',
          status: 409,
          code: 'LAST_ACTIVE_MANAGER',
          detail: 'The last active manager cannot be deactivated.',
        });
        expect(await stored(target)).toMatchObject({ active: true });
        expect(await auditOf(target)).toEqual([]);
      } finally {
        await db.updateTable('users').set({ active: true }).where('id', 'in', others.map((row) => row.id)).execute();
      }
    });

    it('returns 404 RESOURCE_NOT_FOUND for an ID without an account', async () => {
      const missing = '0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b';

      expectUnchangedProblem(await put(missing, { active: false }), 404, 'RESOURCE_NOT_FOUND', missing);
    });

    it.each([
      ['a role change', { role: 'MANAGER' }, ['role']],
      ['a name change', { fullName: 'Someone Else' }, ['fullName']],
      ['a password', { password: 'S3cure-Passw0rd' }, ['password']],
      ['an empty body', {}, ['active', 'permissions']],
      ['a wrong type', { active: 'no' }, ['active']],
    ])('%s is 422 VALIDATION_FAILED and changes nothing', async (_name, body, fields) => {
      const waiter = await freshAccount('WAITER');

      const response = await put(waiter, body);

      expectUnchangedProblem(response, 422, 'VALIDATION_FAILED', waiter);
      expect([...new Set((response.body as { errors: Array<{ field: string }> }).errors.map((error) => error.field))]).toEqual(fields);
      expect(await stored(waiter)).toEqual({ role: 'WAITER', active: true, permissions: [] });
      expect(await auditOf(waiter)).toEqual([]);
    });

    it('is 403 FORBIDDEN for a WAITER and a CHEF; nothing is changed', async () => {
      const waiter = await freshAccount('WAITER');

      for (const as of ['deniz.waiter', 'fatma.chef']) {
        const response = await put(waiter, { active: false }, as);
        expect(response.status).toBe(403);
        expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
      }
      expect(await stored(waiter)).toMatchObject({ active: true });
    });

    it('is 401 UNAUTHENTICATED without a token', async () => {
      const waiter = await freshAccount('WAITER');

      const response = await request(server).put(`/v1/users/${waiter}`).send({ active: false });

      expect(response.status).toBe(401);
      expect(await stored(waiter)).toMatchObject({ active: true });
    });

    it('removing ORDER_LATE_CANCEL takes effect on the waiter\'s next request: the same token gets 403 on a late cancellation', async () => {
      const waiter = await freshAccount('WAITER', { lateCancel: true });
      const chef = await freshAccount('CHEF');
      const flour = await insertIngredient(db, { name: 'Flour for users test', unit: 'g', onHand: 10_000 });
      const pizza = await insertOrderableMenuItem(db, {
        name: 'Pizza for users test',
        price: '240.00',
        updatedBy: ids['anna.manager'],
        lines: [{ ingredientId: flour, quantity: '200' }],
      });
      // The token says ORDER_LATE_CANCEL; only the database decides.
      const waiterToken = `Bearer ${await signTestToken({ sub: waiter, role: 'WAITER', permissions: ['ORDER_LATE_CANCEL'] })}`;
      const created = await request(server)
        .post('/v1/orders')
        .set('Authorization', waiterToken)
        .set('Idempotency-Key', 'users-http-late-cancel-0001')
        .send({ items: [{ menuItemId: pizza, quantity: 1 }] });
      expect(created.status).toBe(201);
      const orderId = (created.body as Order).id;
      await request(server)
        .patch(`/v1/orders/${orderId}/status`)
        .set('Authorization', await bearer(usernameOf(chef)))
        .send({ status: 'PREPARING' })
        .expect(200);

      expect((await put(waiter, { permissions: [] })).status).toBe(200);

      const cancel = await request(server)
        .patch(`/v1/orders/${orderId}/status`)
        .set('Authorization', waiterToken)
        .send({ status: 'CANCELLED', reason: 'Customer left' });
      expect(cancel.status).toBe(403);
      expect(cancel.body).toMatchObject({ code: 'LATE_CANCEL_NOT_PERMITTED' });

      expect((await put(waiter, { permissions: ['ORDER_LATE_CANCEL'] })).status).toBe(200);
      const allowed = await request(server)
        .patch(`/v1/orders/${orderId}/status`)
        .set('Authorization', waiterToken)
        .send({ status: 'CANCELLED', reason: 'Customer left' });
      expect(allowed.status).toBe(200);
    });
  });
});
