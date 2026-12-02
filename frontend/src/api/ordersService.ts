import type { ListOrdersQuery, Order, OrderCreate, OrderPage, OrderStatusUpdate } from './types';

export interface RequestOptions {
  signal?: AbortSignal;
}

/** The only API boundary that screens use. Implementations: HTTP adapter and in-memory mock. */
export interface OrdersService {
  listOrders(query: ListOrdersQuery, options?: RequestOptions): Promise<OrderPage>;
  /**
   * `POST /orders`. `idempotencyKey` names one logical order: after an unclear result the caller
   * retries with the same key and the same body, so the server answers with the order it already
   * created instead of creating a second one.
   */
  createOrder(body: OrderCreate, idempotencyKey: string, options?: RequestOptions): Promise<Order>;
  updateOrderStatus(
    orderId: string,
    update: OrderStatusUpdate,
    idempotencyKey: string,
    options?: RequestOptions,
  ): Promise<Order>;
}
