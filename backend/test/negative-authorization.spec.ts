import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { Role } from '../src/database/database.types';
import { startApi } from './support/api-app';
import { signTestToken } from './support/auth-fixtures';
import { contractOperations, requestPath, ROLES, type ContractOperation } from './support/contract-operations';
import { problemSchemaViolations } from './support/contract-shapes';
import { reachableKysely } from './support/fake-kysely';

// Negative authorization of every operation, derived from api/openapi.yaml without a database: a request
// without a token or with a malformed one is 401 with WWW-Authenticate, and every role that the
// operation's "Roles: …" line leaves out is 403 FORBIDDEN. A role the line names gets past both checks.
//
// The per-order rules of PATCH /orders/{orderId}/status (no "Roles:" line; its table gives the roles per
// target status, and ORDER_LATE_CANCEL) are checked in src/orders/order-transitions.spec.ts,
// src/orders/order-status.service.spec.ts and test/integration/orders-status-http.integration.spec.ts.

const ID = '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a51';
const PROBLEM_JSON = /^application\/problem\+json/;

/**
 * In the contract but not implemented: GET /reservations and GET /reservations/{reservationId} (S4-18
 * follow-up, #288). The last test fails once they exist, so that they join the checks.
 */
const NOT_IMPLEMENTED = ['listReservations', 'getReservation'];

const OPERATIONS = contractOperations();
const PROTECTED = OPERATIONS.filter(
  (operation) => !operation.isPublic && !operation.isPlanned && !NOT_IMPLEMENTED.includes(operation.operationId),
);
const WITH_ROLES = PROTECTED.filter((operation) => operation.roles !== undefined);

type Case = readonly [string, string, ContractOperation];
const byOperation = (operation: ContractOperation): Case => [operation.method.toUpperCase(), operation.path, operation];

function roleCases(allowed: boolean): Array<readonly [string, string, Role, ContractOperation]> {
  return WITH_ROLES.flatMap((operation) =>
    ROLES.filter((role) => (operation.roles ?? []).includes(role) === allowed).map(
      (role) => [operation.method.toUpperCase(), operation.path, role, operation] as const,
    ),
  );
}

describe('negative authorization (api/openapi.yaml)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startApi(reachableKysely(), { trustTokenClaims: true });
  });

  afterAll(() => app.close());

  function send(operation: ContractOperation, authorization?: string) {
    const pending = request(app.getHttpServer())[operation.method](requestPath(operation, ID));
    return authorization === undefined ? pending : pending.set('Authorization', authorization);
  }

  async function sendAs(operation: ContractOperation, role: Role) {
    return send(operation, `Bearer ${await signTestToken({ sub: ID, role, permissions: [] })}`);
  }

  function expectProblem(response: request.Response, status: number, code: string): void {
    expect(response.status).toBe(status);
    expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
    expect(response.body).toMatchObject({ status, code });
    expect(problemSchemaViolations(response.body)).toEqual([]);
  }

  it('reads the roles of the contract: every protected operation has a "Roles:" line except two', () => {
    expect(PROTECTED.filter((operation) => operation.roles === undefined).map((operation) => operation.operationId)).toEqual([
      'getCurrentUser',
      'updateOrderStatus',
    ]);
    expect(PROTECTED.filter((operation) => !operation.responses.includes('401'))).toEqual([]);
    expect(roleCases(false).filter(([, , , operation]) => !operation.responses.includes('403'))).toEqual([]);
    expect(PROTECTED.length).toBeGreaterThan(25);
  });

  it.each(PROTECTED.map(byOperation))(
    '%s %s is 401 UNAUTHENTICATED with WWW-Authenticate: Bearer without a token',
    async (_method, _path, operation) => {
      const response = await send(operation);

      expectProblem(response, 401, 'UNAUTHENTICATED');
      expect(response.headers['www-authenticate']).toBe('Bearer');
    },
  );

  it.each(PROTECTED.map(byOperation))(
    '%s %s is 401 UNAUTHENTICATED with error="invalid_token" for a malformed token',
    async (_method, _path, operation) => {
      const response = await send(operation, 'Bearer not-a-jwt');

      expectProblem(response, 401, 'UNAUTHENTICATED');
      expect(response.headers['www-authenticate']).toBe('Bearer error="invalid_token"');
    },
  );

  it.each(roleCases(false))('%s %s is 403 FORBIDDEN for %s', async (_method, _path, role, operation) => {
    const response = await sendAs(operation, role);

    expectProblem(response, 403, 'FORBIDDEN');
    expect(response.headers['www-authenticate']).toBeUndefined();
  });

  it.each(roleCases(true))('%s %s lets %s past the authentication and role checks', async (_method, _path, role, operation) => {
    const response = await sendAs(operation, role);

    expect([401, 403]).not.toContain(response.status);
  });

  it.each(NOT_IMPLEMENTED)('%s is not implemented yet (404 for every caller)', async (operationId) => {
    const operation = OPERATIONS.find((candidate) => candidate.operationId === operationId) as ContractOperation;

    const response = await sendAs(operation, 'MANAGER');

    expectProblem(response, 404, 'CLIENT_ERROR');
  });
});
