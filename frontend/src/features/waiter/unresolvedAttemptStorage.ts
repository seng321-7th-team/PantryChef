import type { OrderCreate } from '../../api/types';

/**
 * How long after the first send of an order a Retry may still be sent (#156, decided on
 * 3 Dec 2026). The contract keeps a key at least 24 hours and asks clients to stop much earlier.
 */
export const RETRY_WINDOW_MS = 10 * 60 * 1000;

/** The part of `sessionStorage` the submission store uses. */
export type AttemptStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** An order whose result is not known yet, kept for one signed-in user. */
export interface StoredAttempt {
  userId: string;
  key: string;
  body: OrderCreate;
  /** Client time (ms since 1970) of the first send with this key. Retry and reload never change it. */
  firstAttemptAt: number;
}

const KEY_PREFIX = 'pantrychef.unresolvedOrder.';
const VERSION = 1;

/** One entry per user, so another user's attempt is never read. */
export function attemptStorageKey(userId: string): string {
  return KEY_PREFIX + encodeURIComponent(userId);
}

/** `sessionStorage` (same tab only), or null when the browser doesn't allow it. */
export function defaultAttemptStorage(): AttemptStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isOrderBody(value: unknown): value is OrderCreate {
  if (!isRecord(value) || !isOptionalString(value.tableLabel) || !isOptionalString(value.note)) return false;
  const items = value.items;
  return (
    Array.isArray(items) &&
    items.length > 0 &&
    items.every(
      (item) =>
        isRecord(item) &&
        typeof item.menuItemId === 'string' &&
        Number.isInteger(item.quantity) &&
        isOptionalString(item.note),
    )
  );
}

/** The stored attempt of this user, or null. An unreadable entry is removed. */
export function readAttempt(storage: AttemptStorage, userId: string): StoredAttempt | null {
  const name = attemptStorageKey(userId);
  let raw: string | null;
  try {
    raw = storage.getItem(name);
  } catch {
    return null;
  }
  if (raw === null) return null;
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // handled below
  }
  if (
    isRecord(parsed) &&
    parsed.version === VERSION &&
    parsed.userId === userId &&
    typeof parsed.key === 'string' &&
    parsed.key !== '' &&
    Number.isFinite(parsed.firstAttemptAt) &&
    isOrderBody(parsed.body)
  ) {
    return { userId, key: parsed.key, body: parsed.body, firstAttemptAt: parsed.firstAttemptAt as number };
  }
  removeAttempt(storage, userId);
  return null;
}

/** Stores the attempt. Returns false when the browser refused; the attempt then lives in memory only. */
export function writeAttempt(storage: AttemptStorage, attempt: StoredAttempt): boolean {
  try {
    storage.setItem(attemptStorageKey(attempt.userId), JSON.stringify({ version: VERSION, ...attempt }));
    return true;
  } catch {
    return false;
  }
}

/** Removes the user's stored attempt; with `key`, only if it is that attempt. */
export function removeAttempt(storage: AttemptStorage, userId: string, key?: string): void {
  try {
    if (key !== undefined) {
      const raw = storage.getItem(attemptStorageKey(userId));
      if (raw === null) return;
      let storedKey: unknown;
      try {
        storedKey = (JSON.parse(raw) as { key?: unknown }).key;
      } catch {
        storedKey = undefined;
      }
      if (storedKey !== undefined && storedKey !== key) return;
    }
    storage.removeItem(attemptStorageKey(userId));
  } catch {
    // Nothing more to do: the entry stays until the tab is closed.
  }
}
