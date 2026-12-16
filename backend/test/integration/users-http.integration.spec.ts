import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Kysely } from 'kysely';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { Database, Role } from '../../src/database/database.types';
import type { UserProfile } from '../../src/users/users.service';
import { startApi } from '../support/api-app';
import { signTestToken } from '../support/auth-fixtures';
import { problemSchemaViolations, userPageSchemaViolations, userSchemaViolations } from '../support/contract-shapes';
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
});
