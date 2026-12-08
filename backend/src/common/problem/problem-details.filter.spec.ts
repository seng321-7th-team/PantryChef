import {
  ArgumentsHost,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Logger,
  MethodNotAllowedException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ErrorCode } from './error-code';
import { ProblemException, serviceUnavailable } from './problem-details';
import { ProblemDetailsFilter, retryAfterOf, toProblem, wwwAuthenticateFor } from './problem-details.filter';

/** An error shaped like the ones body-parser passes to Express. */
function bodyParserError(status: number, message: string): Error {
  return Object.assign(new Error(message), { status, statusCode: status, expose: true });
}

const unreachable = () =>
  Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:5432'), { code: 'ECONNREFUSED' });

describe('toProblem', () => {
  it('keeps the code and extensions of a ProblemException', () => {
    const problem = toProblem(
      new ProblemException(409, ErrorCode.INSUFFICIENT_STOCK, 'Insufficient stock', {
        extensions: { shortages: [] },
      }),
    );
    expect(problem).toMatchObject({ status: 409, code: 'INSUFFICIENT_STOCK', shortages: [] });
  });

  it('keeps RESOURCE_NOT_FOUND when a module throws it as a ProblemException', () => {
    const problem = toProblem(new ProblemException(404, ErrorCode.RESOURCE_NOT_FOUND, 'Resource not found'));
    expect(problem).toMatchObject({ status: 404, code: ErrorCode.RESOURCE_NOT_FOUND });
  });

  it.each([
    [new BadRequestException('Bad JSON'), 400, ErrorCode.BAD_REQUEST, 'Bad JSON'],
    [new UnauthorizedException('No token'), 401, ErrorCode.UNAUTHENTICATED, 'No token'],
    [new ForbiddenException('Not allowed'), 403, ErrorCode.FORBIDDEN, 'Not allowed'],
    [new NotFoundException('Cannot GET /v1/x'), 404, ErrorCode.CLIENT_ERROR, 'Cannot GET /v1/x'],
    [new MethodNotAllowedException('No'), 405, ErrorCode.CLIENT_ERROR, 'No'],
    [new ConflictException('Busy'), 409, ErrorCode.CLIENT_ERROR, 'Busy'],
    [new HttpException('Too large', 413), 413, ErrorCode.PAYLOAD_TOO_LARGE, 'Too large'],
    [new HttpException('Not JSON', 415), 415, ErrorCode.UNSUPPORTED_MEDIA_TYPE, 'Not JSON'],
    [new HttpException('Unprocessable', 422), 422, ErrorCode.VALIDATION_FAILED, 'Unprocessable'],
    [new HttpException('Slow down', 429), 429, ErrorCode.RATE_LIMITED, 'Slow down'],
    [new HttpException('Gone', 410), 410, ErrorCode.CLIENT_ERROR, 'Gone'],
  ])('maps %p to status %p and code %p', (exception, status, code, detail) => {
    expect(toProblem(exception)).toMatchObject({
      status,
      code,
      detail,
      type: `/problems/${code.toLowerCase().replace(/_/g, '-')}`,
    });
  });

  it('maps a server-side HttpException to INTERNAL_ERROR without leaking its message', () => {
    const problem = toProblem(new HttpException('pool exhausted at 10.0.0.5', 503));
    expect(problem).toMatchObject({ status: 503, code: ErrorCode.INTERNAL_ERROR });
    expect(problem.detail).not.toContain('10.0.0.5');
  });

  it.each([
    ['malformed JSON', bodyParserError(400, 'Unexpected token } in JSON'), 400, ErrorCode.BAD_REQUEST],
    ['a body over the limit', bodyParserError(413, 'request entity too large'), 413, ErrorCode.PAYLOAD_TOO_LARGE],
    ['an unsupported charset', bodyParserError(415, 'unsupported charset "LATIN1"'), 415, ErrorCode.UNSUPPORTED_MEDIA_TYPE],
  ])('maps a body-parser error for %s to its own status and code', (_name, error, status, code) => {
    expect(toProblem(error)).toMatchObject({ status, code });
  });

  it('maps an unreachable database to 503 SERVICE_UNAVAILABLE without leaking the address', () => {
    const problem = toProblem(unreachable());
    expect(problem).toEqual({
      type: '/problems/service-unavailable',
      title: 'Service unavailable',
      status: 503,
      code: ErrorCode.SERVICE_UNAVAILABLE,
      detail: 'The database is unavailable. Nothing was committed; retry after the Retry-After delay.',
    });
  });

  it.each([
    new Error('relation "orders" does not exist'),
    Object.assign(new Error('internal'), { status: 400, expose: false }),
    'a thrown string',
    null,
  ])('maps unexpected error %p to 500 INTERNAL_ERROR with a generic detail', (exception) => {
    const problem = toProblem(exception);
    expect(problem).toMatchObject({
      type: '/problems/internal-error',
      title: 'Internal server error',
      status: 500,
      code: ErrorCode.INTERNAL_ERROR,
    });
    expect(problem.detail).toMatch(/traceId/);
  });
});

describe('retryAfterOf', () => {
  it.each([
    ['an unreachable database', unreachable(), '5'],
    ['serviceUnavailable()', serviceUnavailable(), '5'],
    ['a ProblemException with retryAfterSeconds', new ProblemException(429, ErrorCode.RATE_LIMITED, 'Too many requests', { retryAfterSeconds: 30 }), '30'],
    ['a fractional value (rounded up)', new ProblemException(429, ErrorCode.RATE_LIMITED, 'x', { retryAfterSeconds: 1.2 }), '2'],
    ['a value below 1 (raised to 1)', new ProblemException(429, ErrorCode.RATE_LIMITED, 'x', { retryAfterSeconds: 0 }), '1'],
    ['a ProblemException without it', new ProblemException(409, ErrorCode.INVALID_STATUS_TRANSITION, 'x'), undefined],
    ['a framework 503', new HttpException('x', 503), undefined],
    ['an unexpected error', new Error('x'), undefined],
  ])('%s → %p', (_name, exception, expected) => {
    expect(retryAfterOf(exception)).toBe(expected);
  });
});

describe('wwwAuthenticateFor', () => {
  it.each([
    ['UNAUTHENTICATED without an Authorization header', ErrorCode.UNAUTHENTICATED, undefined, 'Bearer'],
    ['UNAUTHENTICATED with another scheme', ErrorCode.UNAUTHENTICATED, 'Basic d2FpdGVyMDE6eA==', 'Bearer'],
    ['UNAUTHENTICATED with the Bearer scheme but no token', ErrorCode.UNAUTHENTICATED, 'Bearer ', 'Bearer'],
    ['UNAUTHENTICATED with a Bearer token', ErrorCode.UNAUTHENTICATED, 'Bearer abc.def.ghi', 'Bearer error="invalid_token"'],
    ['UNAUTHENTICATED with a lower-case scheme', ErrorCode.UNAUTHENTICATED, 'bearer abc.def.ghi', 'Bearer error="invalid_token"'],
    ['INVALID_CREDENTIALS without an Authorization header', ErrorCode.INVALID_CREDENTIALS, undefined, 'Bearer'],
    ['INVALID_CREDENTIALS with a Bearer token', ErrorCode.INVALID_CREDENTIALS, 'Bearer abc.def.ghi', 'Bearer'],
  ])('%s → %p', (_name, code, authorization, expected) => {
    expect(wwwAuthenticateFor(code, authorization)).toBe(expected);
  });
});

describe('ProblemDetailsFilter', () => {
  function hostFor(url: string, headers: Record<string, string> = {}) {
    const response = {
      status: jest.fn().mockReturnThis(),
      type: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      setHeader: jest.fn().mockReturnThis(),
    };
    const request = { method: 'GET', originalUrl: url, headers };
    const host = {
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
    } as unknown as ArgumentsHost;
    return { host, response };
  }

  let logError: jest.SpyInstance;
  let logWarn: jest.SpyInstance;

  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    logWarn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('writes application/problem+json with instance (path only) and a traceId', () => {
    const { host, response } = hostFor('/v1/orders/42?expand=items');

    new ProblemDetailsFilter().catch(
      new ProblemException(404, ErrorCode.RESOURCE_NOT_FOUND, 'Resource not found', {
        detail: 'Order 42 not found',
      }),
      host,
    );

    expect(response.status).toHaveBeenCalledWith(404);
    expect(response.type).toHaveBeenCalledWith('application/problem+json');
    expect(response.json).toHaveBeenCalledWith({
      type: '/problems/resource-not-found',
      title: 'Resource not found',
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
      detail: 'Order 42 not found',
      instance: '/v1/orders/42',
      traceId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(response.setHeader).not.toHaveBeenCalled();
  });

  it('logs server errors with the same traceId it returns', () => {
    const { host, response } = hostFor('/v1/orders');

    new ProblemDetailsFilter().catch(new Error('boom'), host);

    const [[body]] = response.json.mock.calls as [[{ traceId: string; status: number }]];
    expect(body.status).toBe(500);
    expect(logError).toHaveBeenCalledWith(
      expect.stringContaining(`traceId=${body.traceId}`),
      expect.stringContaining('boom'),
    );
  });

  it('returns 503 with Retry-After: 5 when the database is unreachable, logged as a warning', () => {
    const { host, response } = hostFor('/v1/auth/login');

    new ProblemDetailsFilter().catch(unreachable(), host);

    const [[body]] = response.json.mock.calls as [[{ traceId: string; code: string }]];
    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '5');
    expect(body.code).toBe(ErrorCode.SERVICE_UNAVAILABLE);
    expect(logWarn).toHaveBeenCalledTimes(1);
    expect(logWarn).toHaveBeenCalledWith(expect.stringContaining(`traceId=${body.traceId}`));
    expect(logWarn).toHaveBeenCalledWith(expect.stringContaining('(ECONNREFUSED)'));
    expect(logError).not.toHaveBeenCalled();
  });

  it('writes Retry-After for a ProblemException that sets retryAfterSeconds', () => {
    const { host, response } = hostFor('/v1/orders');

    new ProblemDetailsFilter().catch(serviceUnavailable('Still deadlocked after 3 attempts.', 7), host);

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '7');
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'SERVICE_UNAVAILABLE', detail: 'Still deadlocked after 3 attempts.' }),
    );
    expect(logWarn).toHaveBeenCalledTimes(1);
    expect(logError).not.toHaveBeenCalled();
  });

  it('sends WWW-Authenticate with a 401, invalid_token only when a Bearer token was sent', () => {
    const rejected = hostFor('/v1/auth/me', { authorization: 'Bearer abc.def.ghi' });
    const missing = hostFor('/v1/auth/me');

    new ProblemDetailsFilter().catch(
      new ProblemException(401, ErrorCode.UNAUTHENTICATED, 'Unauthenticated'),
      rejected.host,
    );
    new ProblemDetailsFilter().catch(new UnauthorizedException(), missing.host);

    expect(rejected.response.status).toHaveBeenCalledWith(401);
    expect(rejected.response.setHeader).toHaveBeenCalledWith('WWW-Authenticate', 'Bearer error="invalid_token"');
    expect(missing.response.status).toHaveBeenCalledWith(401);
    expect(missing.response.setHeader).toHaveBeenCalledWith('WWW-Authenticate', 'Bearer');
  });

  it('does not send WWW-Authenticate with a 403', () => {
    const { host, response } = hostFor('/v1/orders', { authorization: 'Bearer abc.def.ghi' });

    new ProblemDetailsFilter().catch(new ForbiddenException(), host);

    expect(response.status).toHaveBeenCalledWith(403);
    expect(response.setHeader).not.toHaveBeenCalled();
  });

  it('does not log client errors', () => {
    const { host } = hostFor('/v1/orders');

    new ProblemDetailsFilter().catch(new ForbiddenException(), host);

    expect(logError).not.toHaveBeenCalled();
    expect(logWarn).not.toHaveBeenCalled();
  });
});
