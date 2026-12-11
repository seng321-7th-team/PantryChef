import { HttpStatus, Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';
import { AuditService } from '../audit/audit.service';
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
 * ready, S3-18 (#147) cancels. One transaction, in the order of the contract's error precedence
 * (api/openapi.yaml 0.4.0; steps 1 and 2 are the HTTP layer's):
 *
 * 1. with an `Idempotency-Key` only: claim it (`updateOrderStatusScope(orderId)`); a replay answers
 *    with the saved response, another body with `422 IDEMPOTENCY_KEY_REUSED` (before step 3);
 * 2. lock the order `FOR UPDATE`: unknown → `404 RESOURCE_NOT_FOUND`;
 * 3. `decideTransition`: role never allowed → `403 FORBIDDEN`; status does not allow it →
 *    `409 INVALID_STATUS_TRANSITION`; late cancellation by a WAITER without `ORDER_LATE_CANCEL` →
 *    `403 LATE_CANCEL_NOT_PERMITTED`; late cancellation without a reason →
 *    `422 CANCELLATION_REASON_REQUIRED`;
 * 3b. read the time of the change once (`readStatusChangeTime`, a `clock_timestamp()` after the lock);
 *    the stock effect and the `orders` and history rows below all use it;
 * 4. the stock effect: `PREPARING` consumes the reservations (`ReservationsService.consumeForOrder`),
 *    a `PENDING` cancellation releases them (`releaseForOrder`); `READY` and a late cancellation
 *    move no stock;
 * 5. the `orders` columns (the cancellation columns for `CANCELLED`) and one `order_status_history`
 *    row (`OrdersRepository.changeStatus`);
 * 6. a cancellation writes its audit entry (`ORDER_CANCELLED` or `ORDER_LATE_CANCELLED`, with the
 *    user, reason and previous status; the time is the transaction's) through `AuditService.record`;
 * 7. read the order back with the `GET /orders/{orderId}` queries and, with a key, save it.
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
    private readonly audit: AuditService,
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

  /** Steps 2 to 7 without the key. */
  private async changeStatus(trx: Transaction<Database>, command: UpdateOrderStatusCommand): Promise<Order> {
    const locked = await this.orders.lockOrderForStatusChange(trx, command.orderId);
    if (locked === undefined) {
      throw orderNotFound(command.orderId);
    }
    const transition = decideTransition(command.user, { orderNumber: locked.order_number, status: locked.status }, command.update);

    // One time for the whole change, read after the order lock (not the transaction's start).
    const at = await this.orders.readStatusChangeTime(trx);

    await this.applyEffect(trx, locked.id, command.user, transition, at);
    await this.orders.changeStatus(trx, {
      at,
      orderId: locked.id,
      from: transition.from,
      to: transition.to,
      changedBy: command.user.id,
      ...(transition.reason !== undefined && { reason: transition.reason }),
    });
    await this.recordAudit(trx, locked.id, command.user, transition);

    const order = await this.queries.findOrder(trx, locked.id);
    if (order === undefined) {
      throw new Error('The order could not be read back in its own transaction.');
    }
    return order;
  }

  /** Step 4: the inventory side of the transition. */
  private async applyEffect(trx: Transaction<Database>, orderId: string, user: AuthenticatedUser, transition: StatusTransition, at: string): Promise<void> {
    switch (transition.kind) {
      case 'START_PREPARATION':
        await this.reservations.consumeForOrder(trx, { orderId, performedBy: user.id, at });
        return;
      case 'CANCEL_PENDING':
        await this.reservations.releaseForOrder(trx, { orderId, performedBy: user.id, at });
        return;
      case 'MARK_READY':
      case 'CANCEL_LATE':
        // No stock movement; a late cancellation never restores consumed stock (ADR-006).
        return;
    }
  }

  /** Step 6: the audit entry of a cancellation, in the same transaction. */
  private async recordAudit(trx: Transaction<Database>, orderId: string, user: AuthenticatedUser, transition: StatusTransition): Promise<void> {
    switch (transition.kind) {
      case 'CANCEL_PENDING':
        await this.audit.record(trx, {
          action: 'ORDER_CANCELLED',
          entityType: 'ORDER',
          entityId: orderId,
          actorId: user.id,
          previousStatus: 'PENDING',
          ...(transition.reason !== undefined && { reason: transition.reason }),
        });
        return;
      case 'CANCEL_LATE':
        await this.audit.record(trx, {
          action: 'ORDER_LATE_CANCELLED',
          entityType: 'ORDER',
          entityId: orderId,
          actorId: user.id,
          previousStatus: transition.from,
          reason: transition.reason,
        });
        return;
      case 'START_PREPARATION':
      case 'MARK_READY':
        return;
    }
  }
}
