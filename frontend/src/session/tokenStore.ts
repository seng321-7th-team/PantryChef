import type { TokenResponse } from '../api/types';

/** What the session keeps between page loads (#133): the token and when it expires, nothing else. */
export interface StoredToken {
  accessToken: string;
  /** Expiry time in milliseconds since the epoch, from `TokenResponse.expiresIn`. */
  expiresAt: number;
}

/** Where the access token is kept. The browser implementation uses `sessionStorage`. */
export interface TokenStore {
  /** The stored token, or `null` when there is none or the stored value can't be read. */
  read(): StoredToken | null;
  /**
   * Stores the token and returns `true`. When it can't be stored it returns `false`, after
   * removing any older value, so an earlier token can't be read again later.
   */
  write(token: StoredToken): boolean;
  clear(): void;
}

export const TOKEN_STORAGE_KEY = 'pantrychef.session';

/** A `TokenResponse` that can't be used: no token, or an `expiresIn` that isn't a positive whole number of seconds. */
export class InvalidTokenResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidTokenResponseError';
  }
}

function isValidExpiresAt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/**
 * Turns a `POST /auth/login` answer into the value to store. The contract requires a non-empty
 * token and `expiresIn` as an integer of at least 1 (seconds); anything else is rejected here,
 * before it is stored or used for a timer.
 */
export function toStoredToken(response: TokenResponse, now: number): StoredToken {
  const { accessToken, expiresIn } = response as { accessToken: unknown; expiresIn: unknown };
  if (typeof accessToken !== 'string' || accessToken === '') {
    throw new InvalidTokenResponseError('The sign-in answer has no access token.');
  }
  if (typeof expiresIn !== 'number' || !Number.isSafeInteger(expiresIn) || expiresIn < 1) {
    throw new InvalidTokenResponseError('The sign-in answer has no valid expiresIn.');
  }
  const expiresAt = now + expiresIn * 1000;
  if (!isValidExpiresAt(expiresAt)) {
    throw new InvalidTokenResponseError('The sign-in answer gives an expiry that cannot be stored.');
  }
  return { accessToken, expiresAt };
}

function isStoredToken(value: unknown): value is StoredToken {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<StoredToken>;
  return typeof candidate.accessToken === 'string' && candidate.accessToken !== '' && isValidExpiresAt(candidate.expiresAt);
}

/**
 * `sessionStorage` token store (#133): one entry per browser tab, gone when the tab closes. No
 * `localStorage`, because tablets in the restaurant are shared. A value that can't be read is
 * removed.
 *
 * Limit: if the browser refuses both writing and removing while still allowing reads, an older
 * value can't be removed. Browsers that block storage normally block reads as well.
 */
export function createSessionStorageTokenStore(storage: Storage = window.sessionStorage): TokenStore {
  function clear() {
    try {
      storage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // Storage not available: there is nothing that can be removed.
    }
  }

  return {
    read() {
      let raw: string | null;
      try {
        raw = storage.getItem(TOKEN_STORAGE_KEY);
      } catch {
        return null;
      }
      if (raw === null) return null;
      let value: unknown;
      try {
        value = JSON.parse(raw);
      } catch {
        value = undefined;
      }
      if (!isStoredToken(value)) {
        clear();
        return null;
      }
      return { accessToken: value.accessToken, expiresAt: value.expiresAt };
    },

    write(token) {
      const value: StoredToken = { accessToken: token.accessToken, expiresAt: token.expiresAt };
      try {
        storage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(value));
        return true;
      } catch {
        // Storage full or blocked: drop the older value, so it can't come back on reload.
        clear();
        return false;
      }
    },

    clear,
  };
}
