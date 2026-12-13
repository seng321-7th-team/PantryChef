import { ApiProblemError, isUncertainOutcome } from '../../api/errors';
import type { Order, OrderStatusUpdate } from '../../api/types';

/**
 * Cancel from "My open orders" (#156) with `PATCH /orders/{orderId}/status` (api/openapi.yaml):
 * a `PENDING` order is cancelled normally (reason optional, reservations released); a `PREPARING`
 * or `READY` order needs a late cancellation (manager, or waiter with `ORDER_LATE_CANCEL`; reason
 * required; consumed stock is not restored).
 */
export type CancelKind = 'normal' | 'late';

export function cancelKindOf(order: Order): CancelKind | null {
  if (order.status === 'PENDING') return 'normal';
  if (order.status === 'PREPARING' || order.status === 'READY') return 'late';
  return null;
}

/** `OrderStatusUpdate.reason`: 3–500 characters, counted as code points like the API. */
export const REASON_MIN_LENGTH = 3;
export const REASON_MAX_LENGTH = 500;

export const REASON_REQUIRED = 'Enter a reason (3–500 characters).';
export const REASON_LENGTH = 'The reason must be 3–500 characters.';

/**
 * The reason check of the contract. A blank reason is left out of a normal cancellation and is
 * missing for a late one. The reason is sent as entered (the API doesn't trim it).
 */
export function reasonProblem(reason: string, kind: CancelKind): string | undefined {
  if (reason.trim() === '') return kind === 'late' ? REASON_REQUIRED : undefined;
  const length = [...reason].length;
  return length < REASON_MIN_LENGTH || length > REASON_MAX_LENGTH ? REASON_LENGTH : undefined;
}

export function toCancelUpdate(reason: string): OrderStatusUpdate {
  return reason.trim() === '' ? { status: 'CANCELLED' } : { status: 'CANCELLED', reason };
}

/**
 * One logical cancel request. A Retry with the same body reuses the key, so the server can answer
 * a request it already applied with its saved response. A different body (for example a reason
 * added after the first attempt) gets a new key: the same key with another body is
 * `422 IDEMPOTENCY_KEY_REUSED`.
 */
export interface CancelAttempt {
  orderId: string;
  body: string;
  key: string;
}

export function attemptFor(
  previous: CancelAttempt | null,
  orderId: string,
  update: OrderStatusUpdate,
  createKey: () => string,
): CancelAttempt {
  const body = JSON.stringify(update);
  return previous !== null && previous.orderId === orderId && previous.body === body ? previous : { orderId, body, key: createKey() };
}

export interface CancelNotice {
  title: string;
  detail: string;
  code?: string | undefined;
}

export interface CancelFailure {
  /** Shown in the dialog, which stays open. */
  notice?: CancelNotice;
  /** Shown under Reason. */
  reasonError?: string;
  /** The dialog closes and the panel shows this instead. */
  panelAlert?: CancelNotice;
  /** Read the list again: the order may have changed. */
  refresh: boolean;
  /** No clear answer: Retry sends the same body with the same key. */
  unclear: boolean;
  /** The order needs a late cancellation now (the kitchen started it meanwhile). */
  becameLate: boolean;
  /** Don't send this key again. */
  dropKey: boolean;
}

const NONE: Omit<CancelFailure, 'refresh'> = { unclear: false, becameLate: false, dropKey: false };
const NOT_CANCELLED = 'The order was not cancelled.';
/**
 * Said after every answer that reads the list again. The refresh is only asked for at that point;
 * the panel says separately if it fails.
 */
export const REFRESH_REQUESTED = 'A refresh of the list was requested.';

function serverText(error: ApiProblemError): string {
  return error.problem?.detail ?? error.problem?.title ?? `The server answered with ${error.status}.`;
}

/**
 * A rejected cancel as messages:
 * - no answer, a 5xx or an unreadable answer: the cancellation may have been recorded; Retry
 *   sends the same request, and closing the dialog doesn't undo it; the list is read again;
 * - `409 INVALID_STATUS_TRANSITION`: the status changed meanwhile; the list is read again;
 * - `403 LATE_CANCEL_NOT_PERMITTED` (scr-05c): a manager has to cancel it; the list is read again;
 * - `422 CANCELLATION_REASON_REQUIRED`: the kitchen started the order meanwhile, so it is a late
 *   cancellation now and needs a reason; the list is read again;
 * - `422 VALIDATION_FAILED` on `reason`: under Reason; `422 IDEMPOTENCY_KEY_REUSED`: the next try
 *   uses a new key;
 * - `404`: the order is gone; anything else (for example `403 FORBIDDEN`): the server's text and
 *   code. A `401` has already ended the session through the shared client.
 */
export function describeCancelFailure(error: unknown, order: Order): CancelFailure {
  const number = `#${order.orderNumber}`;
  if (isUncertainOutcome(error)) {
    return {
      ...NONE,
      unclear: true,
      refresh: true,
      notice: {
        title: "We couldn't confirm the cancellation.",
        detail: `The cancellation may have been recorded. ${REFRESH_REQUESTED} Retry sends the same request again. Closing this dialog doesn't undo a cancellation that went through.`,
        code: error instanceof ApiProblemError ? error.code : undefined,
      },
    };
  }
  if (!(error instanceof ApiProblemError)) {
    return { ...NONE, refresh: false, notice: { title: NOT_CANCELLED, detail: 'Something went wrong. Try again.' } };
  }
  switch (error.code) {
    case 'INVALID_STATUS_TRANSITION':
      return {
        ...NONE,
        refresh: true,
        panelAlert: {
          title: `Order ${number} could not be cancelled.`,
          detail: `Its status changed meanwhile, for example the kitchen started it. ${REFRESH_REQUESTED}`,
          code: error.code,
        },
      };
    case 'LATE_CANCEL_NOT_PERMITTED':
      return {
        ...NONE,
        refresh: true,
        panelAlert: {
          title: `You can't cancel order ${number} because the kitchen has already started it.`,
          detail: `Ask a manager to cancel it. ${REFRESH_REQUESTED}`,
          code: error.code,
        },
      };
    case 'CANCELLATION_REASON_REQUIRED':
      return {
        ...NONE,
        becameLate: true,
        refresh: true,
        reasonError: 'The kitchen has already started this order, so a reason is required (3–500 characters).',
      };
    case 'IDEMPOTENCY_KEY_REUSED':
      return { ...NONE, dropKey: true, refresh: false, notice: { title: NOT_CANCELLED, detail: 'Try again.', code: error.code } };
    default:
      break;
  }
  if (error.status === 404) {
    return { ...NONE, refresh: true, panelAlert: { title: `Order ${number} no longer exists.`, detail: `${serverText(error)} ${REFRESH_REQUESTED}`, code: error.code } };
  }
  const reasonError = error.problem?.errors?.find((fieldError) => fieldError.field === 'reason')?.message;
  const others = (error.problem?.errors ?? []).filter((fieldError) => fieldError.field !== 'reason');
  if (reasonError !== undefined && others.length === 0) return { ...NONE, refresh: false, reasonError };
  const detail = others.length > 0 ? others.map((fieldError) => `${fieldError.field}: ${fieldError.message}`).join(' ') : serverText(error);
  return { ...NONE, refresh: false, ...(reasonError !== undefined ? { reasonError } : {}), notice: { title: NOT_CANCELLED, detail, code: error.code } };
}
