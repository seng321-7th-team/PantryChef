import { createHttpClient, type HttpClientOptions } from './httpClient';
import type { ListMenuItemsQuery, MenuItemPage, MenuService } from './menuService';
import type { RequestOptions } from './ordersService';

/** The same options as the other HTTP services, so the token and session handling are shared. */
export type HttpMenuServiceOptions = HttpClientOptions;

export function createHttpMenuService(options: HttpMenuServiceOptions): MenuService {
  const { request } = createHttpClient(options);

  return {
    listMenuItems(query: ListMenuItemsQuery, requestOptions?: RequestOptions) {
      const params = new URLSearchParams();
      if (query.page !== undefined) params.set('page', String(query.page));
      if (query.size !== undefined) params.set('size', String(query.size));
      if (query.active !== undefined) params.set('active', String(query.active));
      if (query.search !== undefined) params.set('search', query.search);
      const search = params.toString();
      return request<MenuItemPage>(`/menu-items${search ? `?${search}` : ''}`, { method: 'GET' }, requestOptions?.signal);
    },
  };
}
