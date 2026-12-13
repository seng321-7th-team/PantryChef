import { ApiProblemError, NetworkError, RequestAbortedError, UnexpectedResponseError } from '../errors';
import type { ListMenuItemsQuery, MenuItemPage, MenuService } from '../menuService';
import type { RequestOptions } from '../ordersService';
import type { FieldError, MenuItem } from '../types';

// In-memory stand-in for GET /menu-items. It pages, filters and searches like the contract and
// can be told to fail once. `availablePortions` is taken as given: stock and recipes are not
// modelled, so its numbers are not evidence for backend behaviour.

export type MenuFault =
  | 'network' // no answer
  | 'server-error' // 500 INTERNAL_ERROR
  | 'service-unavailable' // 503 SERVICE_UNAVAILABLE
  | 'unreadable'; // 200 with a body that is not JSON

export interface MockMenuServiceOptions {
  /** The whole menu, in the order the mock returns it. */
  items: MenuItem[];
  /** Simulated response time, in ms. */
  latencyMs?: number;
}

export interface MockMenuService extends MenuService {
  failNext(fault: MenuFault): void;
  readonly calls: ListMenuItemsQuery[];
}

function wait(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new RequestAbortedError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new RequestAbortedError());
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** `400 VALIDATION_FAILED` errors for the shared `Page`, `Size` and `Search` parameters (0.3.0, #158). */
function queryErrors(query: ListMenuItemsQuery): FieldError[] {
  const errors: FieldError[] = [];
  if (query.page !== undefined && (!Number.isInteger(query.page) || query.page < 1)) {
    errors.push({ field: 'page', message: 'must be an integer of at least 1' });
  }
  if (query.size !== undefined && (!Number.isInteger(query.size) || query.size < 1 || query.size > 100)) {
    errors.push({ field: 'size', message: 'must be an integer from 1 to 100' });
  }
  if (query.search !== undefined && [...query.search].length > 100) {
    errors.push({ field: 'search', message: 'must be at most 100 characters' });
  }
  return errors;
}

export function createMockMenuService(options: MockMenuServiceOptions): MockMenuService {
  const items = options.items.map((item) => structuredClone(item));
  const latency = options.latencyMs ?? 0;
  const faults: MenuFault[] = [];
  const calls: ListMenuItemsQuery[] = [];

  return {
    calls,

    failNext(fault) {
      faults.push(fault);
    },

    async listMenuItems(query: ListMenuItemsQuery, requestOptions?: RequestOptions): Promise<MenuItemPage> {
      calls.push({ ...query });
      await wait(latency, requestOptions?.signal);
      const fault = faults.shift();
      if (fault === 'network') throw new NetworkError();
      if (fault === 'server-error') {
        throw new ApiProblemError(500, { type: 'about:blank', title: 'Internal server error', status: 500, code: 'INTERNAL_ERROR' });
      }
      if (fault === 'service-unavailable') {
        throw new ApiProblemError(503, { type: 'about:blank', title: 'Service unavailable', status: 503, code: 'SERVICE_UNAVAILABLE' });
      }
      if (fault === 'unreadable') throw new UnexpectedResponseError(200, 'Response body is not valid JSON');

      const errors = queryErrors(query);
      if (errors.length > 0) {
        throw new ApiProblemError(400, { type: 'about:blank', title: 'Validation failed', status: 400, code: 'VALIDATION_FAILED', errors });
      }

      const page = query.page ?? 1;
      const size = query.size ?? 20;
      const needle = query.search?.toLocaleLowerCase();
      const matching = items.filter(
        (item) =>
          (query.active === undefined || item.active === query.active) &&
          (needle === undefined || item.name.toLocaleLowerCase().includes(needle)),
      );
      const start = (page - 1) * size;
      return {
        items: matching.slice(start, start + size).map((item) => structuredClone(item)),
        page: { number: page, size, totalItems: matching.length, totalPages: Math.ceil(matching.length / size) },
      };
    },
  };
}
