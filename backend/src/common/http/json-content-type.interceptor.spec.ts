import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { of } from 'rxjs';
import { ProblemException } from '../problem/problem-details';
import { isJsonContentType, JsonContentTypeInterceptor } from './json-content-type.interceptor';

// The whole HTTP pipeline is checked for every operation of the contract in test/unsupported-media-type.spec.ts.

function contextFor(method: string, contentType?: string): ExecutionContext {
  const headers = contentType === undefined ? {} : { 'content-type': contentType };
  return { switchToHttp: () => ({ getRequest: () => ({ method, headers }) }) } as unknown as ExecutionContext;
}

describe('isJsonContentType', () => {
  it.each(['application/json', 'application/json; charset=utf-8', ' Application/JSON ;charset=UTF-8'])('accepts %j', (value) => {
    expect(isJsonContentType(value)).toBe(true);
  });

  it.each(['text/plain', 'application/x-www-form-urlencoded', 'application/problem+json', 'application/jsonp', ''])(
    'rejects %j',
    (value) => {
      expect(isJsonContentType(value)).toBe(false);
    },
  );
});

describe('JsonContentTypeInterceptor', () => {
  const interceptor = new JsonContentTypeInterceptor();
  const next: CallHandler = { handle: () => of('handled') };

  it.each(['POST', 'PUT', 'PATCH'])('rejects %s with a body that is not JSON as 415 UNSUPPORTED_MEDIA_TYPE', (method) => {
    let thrown: unknown;
    try {
      interceptor.intercept(contextFor(method, 'text/plain'), next);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ProblemException);
    expect((thrown as ProblemException).toProblem()).toEqual({
      type: '/problems/unsupported-media-type',
      title: 'Unsupported media type',
      status: 415,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      detail: 'The request body must be application/json.',
    });
  });

  it.each([
    ['POST', 'application/json; charset=utf-8'],
    ['PUT', undefined],
    ['GET', 'text/plain'],
    ['DELETE', 'text/plain'],
  ])('passes %s with Content-Type %j on to the handler', (method, contentType) => {
    const handled: unknown[] = [];
    interceptor.intercept(contextFor(method, contentType), next).subscribe((value) => handled.push(value));

    expect(handled).toEqual(['handled']);
  });
});
