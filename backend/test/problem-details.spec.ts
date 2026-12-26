import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Kysely } from 'kysely';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { Database, Role } from '../src/database/database.types';
import { startApi } from './support/api-app';
import { signTestToken } from './support/auth-fixtures';
import { problemSchemaViolations } from './support/contract-shapes';
import { kyselyReturning, reachableKysely, unreachableKysely } from './support/fake-kysely';

// The error types that the HTTP pipeline answers on its own (body parser, routing, validation, guards,
// unexpected and database errors) leave the API as `application/problem+json` that matches the `Problem`
// schema of api/openapi.yaml, with a `code` from `ErrorCode`, `instance` and `traceId`. 401, 403 and 415
// are checked for every operation in negative-authorization.spec.ts and unsupported-media-type.spec.ts;
// the business errors in the HTTP integration tests of each module.

const ID = '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a51';
const PROBLEM_JSON = /^application\/problem\+json/;
const ORDER = { items: [{ menuItemId: ID, quantity: 1 }] };

type Tokens = Record<Role, string>;
/** Name, status, code, `instance`, and how to send the request. */
type ErrorCase = [string, number, string, string, (server: App, token: Tokens) => request.Test];

const REACHABLE: ErrorCase[] = [
  ['malformed JSON', 400, 'BAD_REQUEST', `/v1/users/${ID}`, (server, token) =>
    request(server).put(`/v1/users/${ID}`).set('Authorization', token.MANAGER).set('Content-Type', 'application/json').send('{"active": ')],
  ['a missing Idempotency-Key', 400, 'BAD_REQUEST', '/v1/orders', (server, token) =>
    request(server).post('/v1/orders').set('Authorization', token.WAITER).send(ORDER)],
  ['a short Idempotency-Key', 400, 'VALIDATION_FAILED', '/v1/orders', (server, token) =>
    request(server).post('/v1/orders').set('Authorization', token.WAITER).set('Idempotency-Key', 'short').send(ORDER)],
  ['an invalid path parameter', 400, 'VALIDATION_FAILED', '/v1/orders/not-a-uuid', (server, token) =>
    request(server).get('/v1/orders/not-a-uuid').set('Authorization', token.CHEF)],
  ['an invalid query parameter', 400, 'VALIDATION_FAILED', '/v1/inventory', (server, token) =>
    request(server).get('/v1/inventory?page=0').set('Authorization', token.WAITER)],
  ['wrong credentials', 401, 'INVALID_CREDENTIALS', '/v1/auth/login', (server) =>
    request(server).post('/v1/auth/login').send({ username: 'nobody', password: 'S3cure-Passw0rd' })],
  ['an unknown route', 404, 'CLIENT_ERROR', '/v1/no-such-route', (server, token) =>
    request(server).get('/v1/no-such-route').set('Authorization', token.MANAGER)],
  ['an unknown resource', 404, 'RESOURCE_NOT_FOUND', `/v1/orders/${ID}`, (server, token) =>
    request(server).get(`/v1/orders/${ID}`).set('Authorization', token.CHEF)],
  ['a body over the limit', 413, 'PAYLOAD_TOO_LARGE', '/v1/ingredients', (server, token) =>
    request(server).post('/v1/ingredients').set('Authorization', token.MANAGER).send({ name: 'x'.repeat(200 * 1024) })],
  ['an invalid body', 422, 'VALIDATION_FAILED', '/v1/ingredients', (server, token) =>
    request(server).post('/v1/ingredients').set('Authorization', token.MANAGER).send({})],
];

const readInventory: ErrorCase[4] = (server, token) => request(server).get('/v1/inventory').set('Authorization', token.MANAGER);

const failing = (): Kysely<Database> =>
  kyselyReturning(() => {
    throw new Error('unexpected driver failure');
  });

describe.each<[string, () => Kysely<Database>, ErrorCase[]]>([
  ['a reachable database', reachableKysely, REACHABLE],
  ['a database that fails unexpectedly', failing, [['an unexpected error', 500, 'INTERNAL_ERROR', '/v1/inventory', readInventory]]],
  ['an unreachable database', unreachableKysely, [['an unreachable database', 503, 'SERVICE_UNAVAILABLE', '/v1/inventory', readInventory]]],
])('Problem Details with %s', (_name, database, cases) => {
  let app: NestExpressApplication;
  const tokens = {} as Tokens;

  beforeAll(async () => {
    app = await startApi(database(), { trustTokenClaims: true });
    for (const role of ['MANAGER', 'CHEF', 'WAITER'] as const) {
      tokens[role] = `Bearer ${await signTestToken({ sub: ID, role, permissions: [] })}`;
    }
  });

  afterAll(() => app.close());

  it.each(cases)('%s is %i %s', async (_case, status, code, instance, send) => {
    const response = await send(app.getHttpServer(), tokens);

    expect(response.status).toBe(status);
    expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
    expect(response.body).toMatchObject({ status, code, instance, traceId: expect.any(String) });
    expect(problemSchemaViolations(response.body)).toEqual([]);
    expect(response.headers['retry-after']).toBe(status === 503 ? '5' : undefined);
  });
});
