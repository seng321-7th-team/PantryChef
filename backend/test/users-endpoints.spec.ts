import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { Role } from '../src/database/database.types';
import { call, startApi } from './support/api-app';
import { reachableKysely } from './support/fake-kysely';

// Authentication, roles and parameter validation of the /users endpoints (contract 0.5.0), without
// a database: each case is rejected before a service runs. The answers themselves are checked on
// PostgreSQL in integration/users-http.integration.spec.ts.

const ID = '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a51';

type Method = 'get' | 'put';

describe('/users endpoints', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startApi(reachableKysely(), { trustTokenClaims: true });
  });

  afterAll(() => app.close());

  const as = (role: Role, method: Method, path: string, body?: object) => call(app, { id: ID, role }, method, path, body);

  it.each([
    ['get', '/v1/users'],
    ['get', `/v1/users/${ID}`],
  ] as const)('%s %s is 401 UNAUTHENTICATED without an access token', async (method, path) => {
    const response = await request(app.getHttpServer())[method](path);

    expect(response.status).toBe(401);
    expect(response.headers['www-authenticate']).toBe('Bearer');
    expect(response.body).toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it.each([
    ['get', '/users'],
    ['get', `/users/${ID}`],
  ] as const)('%s %s is 403 FORBIDDEN for CHEF and WAITER', async (method, path) => {
    for (const role of ['CHEF', 'WAITER'] as const) {
      const response = await as(role, method, path);
      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
    }
  });

  it('checks the role before the parameters: a WAITER gets 403 even for an invalid userId', async () => {
    const response = await as('WAITER', 'get', '/users/not-a-uuid');
    expect(response.status).toBe(403);
  });

  it.each([
    ['/users?page=0', 'page'],
    ['/users?size=101', 'size'],
    ['/users?role=ADMIN', 'role'],
    ['/users?active=yes', 'active'],
    ['/users/not-a-uuid', 'userId'],
  ])('GET %s is 400 VALIDATION_FAILED on %s for a MANAGER', async (path, field) => {
    const response = await as('MANAGER', 'get', path);

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect((response.body as { errors: Array<{ field: string }> }).errors.map((error) => error.field)).toEqual([field]);
  });

  it('POST /users is not implemented (x-pantrychef-status: planned)', async () => {
    const response = await request(app.getHttpServer()).post('/v1/users').send({});
    expect(response.status).toBe(404);
  });
});
