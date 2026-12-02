import {
  ArgumentsHost,
  BadRequestException,
  ForbiddenException,
  HttpException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ErrorCode } from './error-code';
import { ProblemException } from './problem-details';
import { ProblemDetailsFilter, toProblem } from './problem-details.filter';

describe('toProblem', () => {
  it('keeps the code and extensions of a ProblemException', () => {
    const problem = toProblem(
      new ProblemException(409, ErrorCode.INSUFFICIENT_STOCK, 'Insufficient stock', {
        extensions: { shortages: [] },
      }),
    );
    expect(problem).toMatchObject({ status: 409, code: 'INSUFFICIENT_STOCK', shortages: [] });
  });

  it.each([
    [new BadRequestException('Bad JSON'), 400, ErrorCode.VALIDATION_FAILED, 'Bad JSON'],
    [new UnauthorizedException('No token'), 401, ErrorCode.UNAUTHENTICATED, 'No token'],
    [new ForbiddenException('Not allowed'), 403, ErrorCode.FORBIDDEN, 'Not allowed'],
    [new NotFoundException('Cannot GET /v1/x'), 404, ErrorCode.RESOURCE_NOT_FOUND, 'Cannot GET /v1/x'],
    [new HttpException('Unprocessable', 422), 422, ErrorCode.VALIDATION_FAILED, 'Unprocessable'],
    [new HttpException('Too large', 413), 413, ErrorCode.VALIDATION_FAILED, 'Too large'],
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

  it('maps an Express client error (body-parser) to its own status', () => {
    const parseError = Object.assign(new SyntaxError('Unexpected token } in JSON'), {
      status: 400,
      expose: true,
    });
    expect(toProblem(parseError)).toMatchObject({ status: 400, code: ErrorCode.VALIDATION_FAILED });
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

describe('ProblemDetailsFilter', () => {
  function hostFor(url: string) {
    const response = {
      status: jest.fn().mockReturnThis(),
      type: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    const request = { method: 'GET', originalUrl: url };
    const host = {
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
    } as unknown as ArgumentsHost;
    return { host, response };
  }

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('writes application/problem+json with instance (path only) and a traceId', () => {
    const { host, response } = hostFor('/v1/orders/42?expand=items');

    new ProblemDetailsFilter().catch(new NotFoundException('Order 42 not found'), host);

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
  });

  it('logs server errors with the same traceId it returns', () => {
    const { host, response } = hostFor('/v1/orders');
    const logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    new ProblemDetailsFilter().catch(new Error('boom'), host);

    const [[body]] = response.json.mock.calls as [[{ traceId: string; status: number }]];
    expect(body.status).toBe(500);
    expect(logError).toHaveBeenCalledWith(
      expect.stringContaining(`traceId=${body.traceId}`),
      expect.stringContaining('boom'),
    );
  });

  it('does not log client errors', () => {
    const { host } = hostFor('/v1/orders');
    const logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    new ProblemDetailsFilter().catch(new ForbiddenException(), host);

    expect(logError).not.toHaveBeenCalled();
  });
});
