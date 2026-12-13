import type { ListOrdersQuery, Order, OrderCreate, OrderPage, OrderStatusUpdate } from './types';

export interface RequestOptions {
  signal?: AbortSignal;
}

/** The only API boundary that screens use. Implementations: HTTP adapter and in-memory mock. */
export interface OrdersService {
  listOrders(query: ListOrdersQuery, options?: RequestOptions): Promise<OrderPage>;
  /**
   * `POST /orders`. `idempotencyKey` names one logical order: after an unclear result the caller
   * retries with the same key and the same body. While the server still keeps that key, it answers
   * with the order it already created instead of creating a second one. The contract keeps a key at
   * least 24 hours from when the server starts processing the request that stores it; a failed
   * request stores nothing (#158, 0.3.0).
   */
  createOrder(body: OrderCreate, idempotencyKey: string, options?: RequestOptions): Promise<Order>;
  updateOrderStatus(
    orderId: string,
    update: OrderStatusUpdate,
    idempotencyKey: string,
    options?: RequestOptions,
  ): Promise<Order>;
}
