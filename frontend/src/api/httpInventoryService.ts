import { UnexpectedResponseError } from './errors';
import { createHttpClient, type HttpClientOptions } from './httpClient';
import {
  inventorySearchParams,
  isPageEnvelope,
  movementSearchParams,
  type InventoryService,
} from './inventoryService';
import type { InventoryItemPage, StockMovementPage } from './types';

/**
 * `GET /inventory` and `GET /inventory/movements` through the shared client, so a session passes the
 * same token, request identity and 401 handling as for the other services.
 */
export function createHttpInventoryService(options: HttpClientOptions): InventoryService {
  const { request } = createHttpClient(options);

  async function page<T>(path: string, signal?: AbortSignal): Promise<T> {
    const body = await request<unknown>(path, { method: 'GET' }, signal);
    if (!isPageEnvelope(body)) throw new UnexpectedResponseError(200, 'Expected a page with items and page metadata');
    return body as T;
  }

  return {
    listInventory(query, requestOptions) {
      return page<InventoryItemPage>(`/inventory?${inventorySearchParams(query).toString()}`, requestOptions?.signal);
    },
    listMovements(query, requestOptions) {
      return page<StockMovementPage>(`/inventory/movements?${movementSearchParams(query).toString()}`, requestOptions?.signal);
    },
  };
}
