import { ApiProblemError, isUncertainOutcome, NetworkError, UnexpectedResponseError } from '../../api/errors';
import { characterLength, TABLE_LABEL_MAX_LENGTH } from '../../api/orderCreate';
import type { MenuItem, OrderCreate } from '../../api/types';

/** Message for the table field, or null when the value can be sent. */
export function tableLabelProblem(value: string): string | null {
  return characterLength(value.trim()) > TABLE_LABEL_MAX_LENGTH
    ? `Use at most ${TABLE_LABEL_MAX_LENGTH} characters for the table.`
    : null;
}

/**
 * The `POST /orders` body for the current draft: lines in menu order, the table label without
 * surrounding spaces and left out when empty (it is optional in the contract).
 */
export function buildOrderBody(menu: MenuItem[], draft: ReadonlyMap<string, number>, tableLabel: string): OrderCreate {
  const items = menu
    .filter((item) => draft.has(item.id))
    .map((item) => ({ menuItemId: item.id, quantity: draft.get(item.id)! }));
  const table = tableLabel.trim();
  return table === '' ? { items } : { tableLabel: table, items };
}

export interface OutcomeView {
  title: string;
  detail: string;
  code?: string;
  /** Shortages or field errors, one line each. */
  lines: string[];
}

/**
 * Whether this request was definitely rejected (a 4xx answer), so it created nothing itself.
 * Anything the app can't classify is treated as unclear, so it is never sent again under a new key
 * without the user's decision. For a Retry this says nothing about the earlier request; see
 * `retryRejectedView`.
 */
export function isDefiniteRejection(error: unknown): boolean {
  if (isUncertainOutcome(error)) return false;
  return error instanceof ApiProblemError || error instanceof UnexpectedResponseError;
}

/**
 * The two answers to a Retry that say no order exists for the key: `409 INSUFFICIENT_STOCK` and
 * `422 MENU_ITEM_UNAVAILABLE`. The server claims the key before the menu and stock checks and a
 * failed request stores nothing, so such an answer settles every earlier attempt with the key
 * (API contract 0.3.0, #158). Other answers to a Retry are inconclusive, and `422
 * IDEMPOTENCY_KEY_REUSED` means an order exists (see `isOrderExistsAnswer`).
 */
export function isNoOrderAnswer(error: unknown): boolean {
  return (
    error instanceof ApiProblemError &&
    ((error.status === 409 && error.code === 'INSUFFICIENT_STOCK') || (error.status === 422 && error.code === 'MENU_ITEM_UNAVAILABLE'))
  );
}

/**
 * `422 IDEMPOTENCY_KEY_REUSED`: an order already exists for the key, created with a different body
 * (API contract, "Duplicate-request protection"). Nothing is left to send for this key.
 */
export function isOrderExistsAnswer(error: unknown): boolean {
  return error instanceof ApiProblemError && error.status === 422 && error.code === 'IDEMPOTENCY_KEY_REUSED';
}

export function orderExistsView(): OutcomeView {
  return {
    title: 'An order already exists for this send',
    detail:
      'The server already has an order for it, possibly with different dishes. Nothing new was sent. Check Orders before you take it again.',
    code: 'IDEMPOTENCY_KEY_REUSED',
    lines: [],
  };
}

/** scr-02b and the other definite rejections of a first send: it created nothing, the draft stays editable. */
export function rejectionView(error: unknown): OutcomeView {
  if (error instanceof ApiProblemError) {
    const problem = error.problem;
    const code = error.code;
    if (code === 'INSUFFICIENT_STOCK') {
      return {
        title: 'Order not sent: not enough stock',
        detail: 'Stock changed while you were ordering. Nothing was reserved; change the order and send it again.',
        code,
        lines: (problem?.shortages ?? []).map(
          (s) => `${s.ingredientName}: needs ${s.required} ${s.unit}, only ${s.available} ${s.unit} available.`,
        ),
      };
    }
    if (code === 'MENU_ITEM_UNAVAILABLE') {
      return {
        title: "Order not sent: a dish can't be ordered",
        detail: problem?.detail ?? 'A dish in this order is no longer on the menu. Remove it and send again.',
        code,
        lines: [],
      };
    }
    return {
      title: 'Order not sent',
      detail: problem?.detail ?? problem?.title ?? `The server rejected the order (${error.status}).`,
      ...(code ? { code } : {}),
      lines: (problem?.errors ?? []).map((e) => `${e.field}: ${e.message}`),
    };
  }
  return {
    title: 'Order not sent',
    detail: "The server rejected the order, but its answer couldn't be read.",
    lines: [],
  };
}

/**
 * A Retry of an unclear send was rejected with an answer that doesn't settle the first attempt (for
 * example 401, 403, 400 or `422 VALIDATION_FAILED`). The first request may still have created the
 * order, so the attempt stays locked. The answers that do settle it (`isNoOrderAnswer`) never get
 * here: they unlock the draft like a rejected first send (see `orderSubmissionStore.ts`).
 */
export function retryRejectedView(error: unknown): OutcomeView {
  const status = error instanceof ApiProblemError || error instanceof UnexpectedResponseError ? error.status : undefined;
  const code = error instanceof ApiProblemError ? error.code : undefined;
  const problemText = error instanceof ApiProblemError ? (error.problem?.detail ?? error.problem?.title) : undefined;
  const answer = [status, code].filter((part) => part !== undefined).join(' ');
  return {
    title: "We still couldn't confirm the order.",
    detail:
      `Retry was rejected${answer ? ` (${answer})` : ''}${problemText ? `: ${problemText}` : ''}. ` +
      "That doesn't show whether the first send reached the kitchen, so the order stays as it was sent. " +
      'Retry again, or start a new order after the duplicate warning.',
    ...(code ? { code } : {}),
    lines: rejectionView(error).lines,
  };
}

/** The result of a send is unknown: the order may or may not be in the kitchen. */
export function uncertainView(error: unknown): OutcomeView {
  let cause = 'Something went wrong while sending.';
  let code: string | undefined;
  if (error instanceof NetworkError) cause = 'There was no answer from the server.';
  else if (error instanceof ApiProblemError) {
    cause = `The server answered with an error (${error.status}).`;
    code = error.code;
  } else if (error instanceof UnexpectedResponseError) cause = "The server's answer couldn't be read.";
  return {
    title: "We couldn't confirm the order.",
    detail: `${cause} It may already be in the kitchen. Retry sends exactly the same order again. After a long delay the server may no longer match it to the first attempt, and a second order is possible.`,
    ...(code ? { code } : {}),
    lines: [],
  };
}

/**
 * An unclear attempt kept for this user and shown again after a reload or a new sign-in (#156).
 * Its earlier answer isn't stored, so the cause is not known.
 */
export function recoveredView(): OutcomeView {
  return {
    title: "We couldn't confirm the order.",
    detail:
      'This order was sent, but its result is not known: no answer was received, or the page was reloaded or the session ended first. It may already be in the kitchen. Retry sends exactly the same order again.',
    lines: [],
  };
}
