import { createHttpClient, type HttpClientOptions } from './httpClient';
import { listOrdersSearchParams } from './listOrdersQuery';
import type { OrdersService, RequestOptions } from './ordersService';
import type { ListOrdersQuery, Order, OrderPage, OrderStatusUpdate } from './types';

export type HttpOrdersServiceOptions = HttpClientOptions;

export function createHttpOrdersService(options: HttpOrdersServiceOptions): OrdersService {
  const { request } = createHttpClient(options);

  return {
    async listOrders(query: ListOrdersQuery, requestOptions?: RequestOptions) {
      // Built before the request, so an invalid query (an empty status list) rejects, not sent.
      const params = listOrdersSearchParams(query);
      return request<OrderPage>(`/orders?${params.toString()}`, { method: 'GET' }, requestOptions?.signal);
    },

    updateOrderStatus(orderId: string, update: OrderStatusUpdate, idempotencyKey: string, requestOptions?: RequestOptions) {
      return request<Order>(
        `/orders/${encodeURIComponent(orderId)}/status`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify(update),
        },
        requestOptions?.signal,
      );
    },
  };
}
