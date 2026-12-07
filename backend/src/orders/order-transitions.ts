import { HttpStatus } from '@nestjs/common';
import { forbidden } from '../auth/auth-problems';
import { canLateCancel, type AuthenticatedUser } from '../auth/authenticated-user';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';
import type { OrderStatus, Role } from '../database/database.types';

/** A status that `PATCH /orders/{orderId}/status` may request (`OrderStatusUpdate.status`). */
export type OrderStatusTarget = Exclude<OrderStatus, 'PENDING'>;

/** The order as it is locked for the change: enough to decide the transition. */
export interface OrderForTransition {
  /** `orders.order_number`, for the error details. */
  orderNumber: string;
  status: OrderStatus;
}

/** The validated request: `OrderStatusUpdate`. */
export interface RequestedTransition {
  status: OrderStatusTarget;
  reason?: string;
}

/** A transition of the contract's table that the caller may perform. */
export type StatusTransition =
  /** `PENDING → PREPARING` (CHEF): reservations consumed, `onHand` deducted once. */
  | { kind: 'START_PREPARATION'; from: 'PENDING'; to: 'PREPARING'; reason?: string }
  /** `PREPARING → READY` (CHEF): no stock movement. */
  | { kind: 'MARK_READY'; from: 'PREPARING'; to: 'READY'; reason?: string }
  /** `PENDING → CANCELLED` (WAITER, MANAGER): reservations released, `ORDER_CANCELLED` audit entry. */
  | { kind: 'CANCEL_PENDING'; from: 'PENDING'; to: 'CANCELLED'; reason?: string }
  /**
   * `PREPARING`/`READY` → `CANCELLED` (MANAGER, or WAITER with `ORDER_LATE_CANCEL`): no stock change,
   * `ORDER_LATE_CANCELLED` audit entry; the reason is required.
   */
  | { kind: 'CANCEL_LATE'; from: 'PREPARING' | 'READY'; to: 'CANCELLED'; reason: string };

/**
 * Targets each role may ever request (`updateOrderStatus` table, ADR-006). Any other target is
 * `403 FORBIDDEN` whatever the order's status (error precedence step 4).
 */
const TARGETS_BY_ROLE: Readonly<Record<Role, readonly OrderStatusTarget[]>> = {
  CHEF: ['PREPARING', 'READY'],
  WAITER: ['CANCELLED'],
  MANAGER: ['CANCELLED'],
};

function invalidTransition(order: OrderForTransition, target: OrderStatusTarget): ProblemException {
  const detail =
    order.status === target
      ? `Order ${order.orderNumber} is already ${target}${target === 'PREPARING' ? '; stock was not deducted again' : ''}.`
      : `Order ${order.orderNumber} is ${order.status}; it cannot change to ${target}.`;
  return new ProblemException(HttpStatus.CONFLICT, ErrorCode.INVALID_STATUS_TRANSITION, 'Invalid status transition', { detail });
}

function lateCancelNotPermitted(): ProblemException {
  return new ProblemException(HttpStatus.FORBIDDEN, ErrorCode.LATE_CANCEL_NOT_PERMITTED, 'Late cancellation not permitted', {
    detail: 'Only a manager or a waiter with ORDER_LATE_CANCEL may cancel an order in PREPARING or READY.',
  });
}

function cancellationReasonRequired(): ProblemException {
  return new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.CANCELLATION_REASON_REQUIRED, 'Cancellation reason required', {
    detail: 'A reason is required to cancel an order in PREPARING or READY.',
  });
}

/**
 * Steps 4 to 7 of the contract's error precedence for a locked, existing order (steps 1 and 2
 * are the HTTP layer's, step 3 is the order lookup). The first failing check decides:
 *
 * 4. the role may never request the target → `403 FORBIDDEN`;
 * 5. the order's status does not allow the transition → `409 INVALID_STATUS_TRANSITION`, also
 *    for a repeat without a matching `Idempotency-Key`;
 * 6. a late cancellation (`PREPARING`/`READY` → `CANCELLED`) by a WAITER without
 *    `ORDER_LATE_CANCEL` → `403 LATE_CANCEL_NOT_PERMITTED` (`canLateCancel`, ADR-006);
 * 7. a late cancellation without a `reason` → `422 CANCELLATION_REASON_REQUIRED`.
 */
export function decideTransition(user: AuthenticatedUser, order: OrderForTransition, requested: RequestedTransition): StatusTransition {
  if (!TARGETS_BY_ROLE[user.role].includes(requested.status)) {
    throw forbidden();
  }
  const reason = requested.reason === undefined ? {} : { reason: requested.reason };
  if (requested.status === 'PREPARING' && order.status === 'PENDING') {
    return { kind: 'START_PREPARATION', from: 'PENDING', to: 'PREPARING', ...reason };
  }
  if (requested.status === 'READY' && order.status === 'PREPARING') {
    return { kind: 'MARK_READY', from: 'PREPARING', to: 'READY', ...reason };
  }
  if (requested.status === 'CANCELLED' && order.status === 'PENDING') {
    return { kind: 'CANCEL_PENDING', from: 'PENDING', to: 'CANCELLED', ...reason };
  }
  if (requested.status === 'CANCELLED' && (order.status === 'PREPARING' || order.status === 'READY')) {
    if (!canLateCancel(user)) {
      throw lateCancelNotPermitted();
    }
    if (requested.reason === undefined) {
      throw cancellationReasonRequired();
    }
    return { kind: 'CANCEL_LATE', from: order.status, to: 'CANCELLED', reason: requested.reason };
  }
  throw invalidTransition(order, requested.status);
}
