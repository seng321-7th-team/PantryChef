import { HttpStatus, Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';
import type { AuthenticatedUser } from '../auth/authenticated-user';
import { DatabaseService } from '../database/database.service';
import type { Database, JsonValue } from '../database/database.types';
import { runInTransaction } from '../database/transaction';
import { ReservationsService } from '../inventory/reservations.service';
import type { OrderStatusUpdateDto } from './dto/order-status-update.dto';
import { IdempotencyService, updateOrderStatusScope, type IdempotencyKeyRef } from './idempotency/idempotency.service';
import { requestHash } from './idempotency/request-hash';
import { orderNotFound, OrderQueriesService } from './order-queries.service';
import { decideTransition, type StatusTransition } from './order-transitions';
import type { Order } from './order.types';
import { OrdersRepository } from './orders.repository';

/** `PATCH /orders/{orderId}/status` after the guards and the parameter and body checks. */
export interface UpdateOrderStatusCommand {
  /** The authenticated caller: role and permissions decide what it may do. */
  user: AuthenticatedUser;
  /** The checked path parameter. */
  orderId: string;
  /** The checked optional `Idempotency-Key`; undefined when it was not sent. */
  idempotencyKey?: string;
  /** The validated body; its canonical JSON is the request hash. */
  update: OrderStatusUpdateDto;
}

/** The answer of `PATCH /orders/{orderId}/status`: always `200`, either new or the saved response of the key. */
export interface UpdateOrderStatusResult {
  status: number;
  /** The `Order` after the change; on a replay, the body saved with the key. */
  body: Order | JsonValue;
  /** No headers are stored for a status change; kept for the shape of a saved response. */
  headers: Record<string, string>;
  /** True when this is the saved response of an earlier request (`Idempotent-Replayed: true`). */
  replayed: boolean;
}

/**
 * Status changes of an order (`PATCH /orders/{orderId}/status`): S3-17 (#146) prepares and marks
 * ready. One transaction, in the order of the contract's error precedence (api/openapi.yaml 0.4.0;
 * steps 1 and 2 are the HTTP layer's):
 *
 * 1. with an `Idempotency-Key` only: claim it (`updateOrderStatusScope(orderId)`); a replay answers
 *    with the saved response, another body with `422 IDEMPOTENCY_KEY_REUSED` (before step 3);
 * 2. lock the order `FOR UPDATE`: unknown → `404 RESOURCE_NOT_FOUND`;
 * 3. `decideTransition`: role never allowed → `403 FORBIDDEN`; status does not allow it →
 *    `409 INVALID_STATUS_TRANSITION`;
 * 4. the effect: `PREPARING` consumes the reservations (`ReservationsService.consumeForOrder`),
 *    `READY` moves no stock;
 * 5. the `orders` columns and one `order_status_history` row (`OrdersRepository.changeStatus`);
 * 6. read the order back with the `GET /orders/{orderId}` queries and, with a key, save it.
 *
 * The first failure rolls everything back, the key claim included, so nothing is stored for a
 * failed request. Lock order K13: `orders` (FOR UPDATE) → `inventory` (FOR UPDATE, ascending
 * ingredient id). A deadlock or serialization failure reruns the whole transaction
 * (`runInTransaction`).
 */
@Injectable()
export class OrderStatusService {
  constructor(
    private readonly database: DatabaseService,
    private readonly idempotency: IdempotencyService,
    private readonly orders: OrdersRepository,
    private readonly queries: OrderQueriesService,
    private readonly reservations: ReservationsService,
  ) {}

  updateStatus(command: UpdateOrderStatusCommand): Promise<UpdateOrderStatusResult> {
    const key: IdempotencyKeyRef | undefined =
      command.idempotencyKey === undefined
        ? undefined
        : { userId: command.user.id, scope: updateOrderStatusScope(command.orderId), key: command.idempotencyKey };
    const hash = key === undefined ? undefined : requestHash(command.update);

    return runInTransaction(this.database.db, async (trx) => {
      if (key !== undefined && hash !== undefined) {
        const claim = await this.idempotency.claim(trx, { ...key, requestHash: hash });
        if (claim.outcome === 'replay') {
          return { ...claim.response, replayed: true };
        }
      }

      const order = await this.changeStatus(trx, command);
      const response = { status: HttpStatus.OK, body: order, headers: {} };
      if (key !== undefined) {
        // `Order` holds only JSON values; the interface just has no index signature.
        await this.idempotency.complete(trx, { ...key, response: { ...response, body: order as unknown as JsonValue } });
      }
      return { ...response, replayed: false };
    });
  }

  /** Steps 2 to 6 without the key. */
  private async changeStatus(trx: Transaction<Database>, command: UpdateOrderStatusCommand): Promise<Order> {
    const locked = await this.orders.lockOrderForStatusChange(trx, command.orderId);
    if (locked === undefined) {
      throw orderNotFound(command.orderId);
    }
    const transition = decideTransition(command.user, { orderNumber: locked.order_number, status: locked.status }, command.update);

    await this.applyEffect(trx, locked.id, command.user, transition);
    await this.orders.changeStatus(trx, {
      orderId: locked.id,
      from: transition.from,
      to: transition.to,
      changedBy: command.user.id,
      ...(transition.reason !== undefined && { reason: transition.reason }),
    });

    const order = await this.queries.findOrder(trx, locked.id);
    if (order === undefined) {
      throw new Error('The order could not be read back in its own transaction.');
    }
    return order;
  }

  /** Step 4: the inventory side of the transition. */
  private async applyEffect(trx: Transaction<Database>, orderId: string, user: AuthenticatedUser, transition: StatusTransition): Promise<void> {
    switch (transition.kind) {
      case 'START_PREPARATION':
        await this.reservations.consumeForOrder(trx, { orderId, performedBy: user.id });
        return;
      case 'MARK_READY':
        return;
    }
  }
}
