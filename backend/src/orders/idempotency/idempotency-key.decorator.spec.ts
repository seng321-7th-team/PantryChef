import { Body, Controller, HttpStatus, Module, Post, type ExecutionContext } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { IsInt, Min } from 'class-validator';
import request from 'supertest';
import type { App } from 'supertest/types';
import { configureApp } from '../../app.setup';
import { ErrorCode } from '../../common/problem/error-code';
import { ProblemException } from '../../common/problem/problem-details';
import {
  IdempotencyKey,
  idempotencyKeyError,
  idempotencyKeyFromContext,
  invalidParameters,
  parseIdempotencyKey,
} from './idempotency-key.decorator';

function problemOf(call: () => unknown): ProblemException {
  try {
    call();
  } catch (error) {
    if (error instanceof ProblemException) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected a ProblemException');
}

function contextWithHeaders(headers: Record<string, string | string[]>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  } as unknown as ExecutionContext;
}

describe('parseIdempotencyKey', () => {
  it.each([
    ['missing', undefined],
    ['sent without a value', ''],
  ])('returns 400 BAD_REQUEST when the header is %s', (_case, value) => {
    const problem = problemOf(() => parseIdempotencyKey(value));

    expect(problem.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(problem.toProblem()).toEqual({
      type: '/problems/bad-request',
      title: 'Bad request',
      status: 400,
      code: ErrorCode.BAD_REQUEST,
      detail: 'The Idempotency-Key header is required.',
    });
  });

  it.each([
    ['7 characters', 'a'.repeat(7)],
    ['65 characters', 'a'.repeat(65)],
    ['1 character', 'x'],
  ])('returns 400 VALIDATION_FAILED naming the header for a key of %s', (_case, value) => {
    const problem = problemOf(() => parseIdempotencyKey(value));

    expect(problem.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(problem.toProblem()).toEqual({
      type: '/problems/validation-failed',
      title: 'Bad request',
      status: 400,
      code: ErrorCode.VALIDATION_FAILED,
      detail: 'One or more parameters are invalid.',
      errors: [{ field: 'Idempotency-Key', message: 'Idempotency-Key must be between 8 and 64 characters long' }],
    });
  });

  it.each([
    ['8 characters', 'a'.repeat(8)],
    ['64 characters', 'b'.repeat(64)],
    ['a UUID', '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01'],
    ['any characters, since the contract sets no character set', 'key with spaces/+=_!'],
  ])('accepts a key of %s unchanged', (_case, value) => {
    expect(parseIdempotencyKey(value)).toBe(value);
  });

  it('checks repeated headers as one value joined with ", ", as Node.js does', () => {
    expect(parseIdempotencyKey(['first-key', 'second-key'])).toBe('first-key, second-key');
    expect(problemOf(() => parseIdempotencyKey(['a'.repeat(40), 'b'.repeat(40)])).code).toBe(ErrorCode.VALIDATION_FAILED);
  });
});

describe('idempotencyKeyError (optional header of PATCH /orders/{orderId}/status)', () => {
  it.each([
    ['empty: an optional header that is sent without a value is still sent', ''],
    ['7 characters', 'a'.repeat(7)],
    ['65 characters', 'a'.repeat(65)],
  ])('names the header for a key that is %s', (_case, key) => {
    expect(idempotencyKeyError(key)).toEqual({
      field: 'Idempotency-Key',
      message: 'Idempotency-Key must be between 8 and 64 characters long',
    });
  });

  it.each(['a'.repeat(8), 'b'.repeat(64)])('accepts %s', (key) => {
    expect(idempotencyKeyError(key)).toBeUndefined();
  });
});

describe('invalidParameters', () => {
  it('builds the 400 VALIDATION_FAILED of ContractValidationPipe with every error', () => {
    const errors = [
      { field: 'orderId', message: 'orderId must be a UUID' },
      { field: 'Idempotency-Key', message: 'too short' },
    ];

    expect(invalidParameters(errors).toProblem()).toEqual({
      type: '/problems/validation-failed',
      title: 'Bad request',
      status: 400,
      code: ErrorCode.VALIDATION_FAILED,
      detail: 'One or more parameters are invalid.',
      errors,
    });
  });
});

describe('idempotencyKeyFromContext', () => {
  it('reads the header of the current HTTP request (Node.js stores header names in lower case)', () => {
    expect(idempotencyKeyFromContext(undefined, contextWithHeaders({ 'idempotency-key': 'order-key-0001' }))).toBe(
      'order-key-0001',
    );
  });

  it('rejects a request without the header', () => {
    expect(problemOf(() => idempotencyKeyFromContext(undefined, contextWithHeaders({}))).code).toBe(ErrorCode.BAD_REQUEST);
  });
});

class ProbeBodyDto {
  @IsInt()
  @Min(1)
  quantity!: number;
}

@Controller('probe')
class ProbeController {
  @Post()
  create(@Body() body: ProbeBodyDto, @IdempotencyKey() key: string): { key: string; quantity: number } {
    return { key, quantity: body.quantity };
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

describe('@IdempotencyKey() in the HTTP pipeline', () => {
  let app: NestExpressApplication;
  let server: App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [ProbeModule] }).compile();
    app = configureApp(moduleRef.createNestApplication<NestExpressApplication>({ logger: false }));
    await app.init();
    server = app.getHttpServer();
  });

  afterAll(async () => {
    await app.close();
  });

  it('passes a valid key to the handler', async () => {
    const response = await request(server).post('/v1/probe').set('Idempotency-Key', '  order-key-0001  ').send({ quantity: 2 });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ key: 'order-key-0001', quantity: 2 });
  });

  it('answers a missing header with 400 BAD_REQUEST as problem+json', async () => {
    const response = await request(server).post('/v1/probe').send({ quantity: 2 });

    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(response.body).toMatchObject({ status: 400, code: 'BAD_REQUEST', instance: '/v1/probe' });
  });

  it('answers a short key with 400 VALIDATION_FAILED and errors[].field = Idempotency-Key', async () => {
    const response = await request(server).post('/v1/probe').set('Idempotency-Key', 'short').send({ quantity: 2 });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      errors: [{ field: 'Idempotency-Key', message: 'Idempotency-Key must be between 8 and 64 characters long' }],
    });
  });

  it('reports the header before an invalid body (400 before 422), whatever the parameter order', async () => {
    const missing = await request(server).post('/v1/probe').send({ quantity: 0 });
    const tooShort = await request(server).post('/v1/probe').set('Idempotency-Key', 'short').send({ quantity: 0 });
    const valid = await request(server).post('/v1/probe').set('Idempotency-Key', 'order-key-0001').send({ quantity: 0 });

    const codeOf = (response: request.Response): unknown => (response.body as { code?: unknown }).code;

    expect([missing.status, codeOf(missing)]).toEqual([400, 'BAD_REQUEST']);
    expect([tooShort.status, codeOf(tooShort)]).toEqual([400, 'VALIDATION_FAILED']);
    expect([valid.status, codeOf(valid)]).toEqual([422, 'VALIDATION_FAILED']);
  });
});
