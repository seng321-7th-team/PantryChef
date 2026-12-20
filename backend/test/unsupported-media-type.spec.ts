import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { startApi } from './support/api-app';
import { signTestToken } from './support/auth-fixtures';
import { contractOperations, requestPath, type ContractOperation } from './support/contract-operations';
import { problemSchemaViolations } from './support/contract-shapes';
import { reachableKysely } from './support/fake-kysely';

// `415 UNSUPPORTED_MEDIA_TYPE` (`UnsupportedMediaType` in api/openapi.yaml) for every operation that
// takes a request body, without a database. The operations come from the contract.

const ID = '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a51';
const PROBLEM_JSON = /^application\/problem\+json/;

const OPERATIONS = contractOperations();
const WITH_BODY = OPERATIONS.filter((operation) => operation.hasRequestBody && operation.responses.includes('415'));

describe('415 UNSUPPORTED_MEDIA_TYPE for a request body that is not application/json', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startApi(reachableKysely(), { trustTokenClaims: true });
  });

  afterAll(() => app.close());

  /** Sends the operation as a user it allows (no token for a public operation). */
  async function send(operation: ContractOperation, contentType: string | undefined, body?: string) {
    let pending = request(app.getHttpServer())[operation.method](requestPath(operation, ID));
    if (!operation.isPublic) {
      const role = operation.roles?.[0] ?? 'MANAGER';
      pending = pending.set('Authorization', `Bearer ${await signTestToken({ sub: ID, role, permissions: [] })}`);
    }
    if (contentType !== undefined) {
      pending = pending.set('Content-Type', contentType);
    }
    return body === undefined ? pending : pending.send(body);
  }

  it('covers every implemented operation with a request body, PUT /users/{userId} included', () => {
    const withoutResponse = OPERATIONS.filter(
      (operation) => operation.hasRequestBody && !operation.isPlanned && !operation.responses.includes('415'),
    );

    expect(withoutResponse).toEqual([]);
    expect(WITH_BODY.map((operation) => operation.operationId)).toEqual(
      expect.arrayContaining(['login', 'updateUser', 'createOrder', 'updateOrderStatus', 'replaceRecipe']),
    );
    // Only POST, PUT and PATCH take a body, and each of them does.
    expect(
      OPERATIONS.filter((operation) => ['post', 'put', 'patch'].includes(operation.method) !== operation.hasRequestBody),
    ).toEqual([]);
  });

  it.each(WITH_BODY.map((operation) => [operation.method.toUpperCase(), operation.path, operation] as const))(
    '%s %s answers 415 UNSUPPORTED_MEDIA_TYPE for text/plain',
    async (_method, _path, operation) => {
      const response = await send(operation, 'text/plain', '{"status":"PREPARING"}');

      expect(response.status).toBe(415);
      expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
      expect(response.body).toMatchObject({ status: 415, code: 'UNSUPPORTED_MEDIA_TYPE' });
      expect(problemSchemaViolations(response.body)).toEqual([]);
    },
  );

  const login = OPERATIONS.find((operation) => operation.operationId === 'login') as ContractOperation;
  const updateUser = OPERATIONS.find((operation) => operation.operationId === 'updateUser') as ContractOperation;

  it('answers 415 for a form body, which the server could otherwise read', async () => {
    const response = await send(login, 'application/x-www-form-urlencoded', 'username=waiter01&password=S3cure-Passw0rd');

    expect(response.status).toBe(415);
    expect(response.body).toMatchObject({ code: 'UNSUPPORTED_MEDIA_TYPE' });
  });

  it.each(['application/json', 'application/json; charset=utf-8', 'Application/JSON ; charset=UTF-8'])(
    'accepts %s',
    async (contentType) => {
      const response = await send(login, contentType, JSON.stringify({ username: 'nobody', password: 'S3cure-Passw0rd' }));

      // No such account in the empty fake database: the body was read and checked.
      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    },
  );

  it('leaves a request without Content-Type to body validation, as before', async () => {
    const response = await send(updateUser, undefined);

    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('checks the token and the role first: 401 without a token, 403 for a role the operation does not allow', async () => {
    const path = requestPath(updateUser, ID);
    const waiter = await signTestToken({ sub: ID, role: 'WAITER', permissions: [] });

    const unauthenticated = await request(app.getHttpServer()).put(path).set('Content-Type', 'text/plain').send('x');
    const forbidden = await request(app.getHttpServer())
      .put(path)
      .set('Authorization', `Bearer ${waiter}`)
      .set('Content-Type', 'text/plain')
      .send('x');

    expect(unauthenticated.status).toBe(401);
    expect(forbidden.status).toBe(403);
  });
});
