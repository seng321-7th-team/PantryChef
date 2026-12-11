import type { OrdersConfig } from './createOrdersService';
import type { HttpClientOptions } from './httpClient';
import { createHttpMenuService } from './httpMenuService';
import type { MenuService } from './menuService';
import { createMockMenuService } from './mock/mockMenuService';
import { sampleMenuItems } from './mock/sampleScreens';

/**
 * The menu service for the configured mode. Like the orders service there is no fallback between
 * modes: http mode never returns the sample menu.
 *
 * `httpOptions` are the shared client options, so a session (#133) can pass its token, request
 * identity and 401 handler the same way it does for the orders service.
 */
export function createMenuService(
  config: Pick<OrdersConfig, 'mode' | 'apiBaseUrl'>,
  httpOptions: Omit<HttpClientOptions, 'baseUrl'>,
): MenuService {
  if (config.mode === 'http') {
    return createHttpMenuService({ ...httpOptions, baseUrl: config.apiBaseUrl });
  }
  // The menu of the New order frame scr-02a, the same sample items the waiter screen shows today.
  return createMockMenuService({ items: sampleMenuItems(), latencyMs: 300 });
}
