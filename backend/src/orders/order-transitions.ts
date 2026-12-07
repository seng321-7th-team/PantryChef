import { HttpStatus } from '@nestjs/common';
import { forbidden } from '../auth/auth-problems';
import type { AuthenticatedUser } from '../auth/authenticated-user';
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
  | { kind: 'MARK_READY'; from: 'PREPARING'; to: 'READY'; reason?: string };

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

/**
 * Steps 4 and 5 of the contract's error precedence for a locked, existing order (steps 1 and 2
 * are the HTTP layer's, step 3 is the order lookup). The first failing check decides:
 *
 * 4. the role may never request the target → `403 FORBIDDEN`;
 * 5. the order's status does not allow the transition → `409 INVALID_STATUS_TRANSITION`, also
 *    for a repeat without a matching `Idempotency-Key`.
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
  throw invalidTransition(order, requested.status);
}
