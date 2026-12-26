import { ApiProblemError, NetworkError, RequestAbortedError, UnexpectedResponseError } from './errors';
import type { Problem } from './types';
import { trimTrailingSlashes } from '../trimTrailingSlashes';

export interface HttpClientOptions {
  /** Base path of the API, for example "/v1". */
  baseUrl: string;
  /** Supplies the bearer token. If it throws, the request is not sent and that error is thrown. */
  getAccessToken: () => string | null | undefined | Promise<string | null | undefined>;
  /**
   * Read when a request is sent, together with the token, and handed back in `onUnauthorized`. A
   * session returns the identity of its current sign-in here, so an answer to a request of an
   * earlier sign-in can be told apart even when the token string is the same.
   */
  getRequestContext?: () => unknown;
  /**
   * Called when a request of this client is answered with 401, before the error is thrown. The
   * request is not retried, and an error thrown here never replaces the request's error.
   * Leave it out for public requests such as `POST /auth/login`.
   */
  onUnauthorized?: (event: UnauthorizedEvent) => void;
  fetchImpl?: typeof fetch;
}

export interface UnauthorizedEvent {
  /** The bearer token the request sent. */
  token: string | null;
  /** What `getRequestContext` returned when the request was sent. */
  context: unknown;
  error: ApiProblemError;
}

function report(error: unknown) {
  if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
  else console.error(error);
}

/** Shared request logic for the HTTP services. It has no mock fallback: errors are thrown to the caller. */
export interface HttpClient {
  /**
   * Sends a request to `baseUrl + path` and returns the parsed JSON body of a 2xx answer.
   * `checkBody`, when given, returns a reason when that body doesn't have the expected structure;
   * the answer is then an `UnexpectedResponseError` with the response status, like a body that
   * isn't JSON (for a 2xx answer an uncertain outcome, see `isUncertainOutcome`).
   */
  request<T>(path: string, init: RequestInit, signal?: AbortSignal, checkBody?: (body: unknown) => string | null): Promise<T>;
}

function isProblem(value: unknown): value is Problem {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Problem).status === 'number' &&
    typeof (value as Problem).code === 'string'
  );
}

function mediaType(response: Response): string {
  return (response.headers.get('Content-Type') ?? '').split(';')[0]!.trim().toLowerCase();
}

export function createHttpClient(options: HttpClientOptions): HttpClient {
  const baseUrl = trimTrailingSlashes(options.baseUrl);
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));

  async function request<T>(
    path: string,
    init: RequestInit,
    signal?: AbortSignal,
    checkBody?: (body: unknown) => string | null,
  ): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json, application/problem+json');
    // Both are read in the same synchronous step, so they always belong to the same sign-in.
    const context = options.getRequestContext?.();
    const token = await options.getAccessToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);

    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, { ...init, headers, signal: signal ?? null });
    } catch (error) {
      if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
        throw new RequestAbortedError();
      }
      throw new NetworkError('Network request failed', { cause: error });
    }

    const type = mediaType(response);
    if (!response.ok) {
      let problem: Problem | undefined;
      if (type === 'application/problem+json' || type === 'application/json') {
        const body: unknown = await response.json().catch(() => undefined);
        if (isProblem(body)) problem = body;
      }
      const error = new ApiProblemError(response.status, problem);
      if (response.status === 401 && options.onUnauthorized) {
        try {
          options.onUnauthorized({ token: token || null, context, error });
        } catch (handlerError) {
          report(handlerError);
        }
      }
      throw error;
    }

    if (type !== 'application/json') {
      throw new UnexpectedResponseError(response.status, `Expected application/json, got "${type || 'none'}"`);
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new UnexpectedResponseError(response.status, 'Response body is not valid JSON');
    }
    const problem = checkBody?.(body);
    if (problem) {
      throw new UnexpectedResponseError(response.status, `Unexpected response body: ${problem}`);
    }
    return body as T;
  }

  return { request };
}
