import { describe, expect, it, vi } from 'vitest';
import type { TokenResponse } from '../api/types';
import { createSessionStorageTokenStore, TOKEN_STORAGE_KEY, toStoredToken } from './tokenStore';

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, String(value)),
  };
}

describe('toStoredToken', () => {
  it('keeps only the token and computes expiresAt from expiresIn', () => {
    const response: TokenResponse = {
      accessToken: 'jwt-abc',
      tokenType: 'Bearer',
      expiresIn: 3600,
      user: {
        id: '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01',
        username: 'waiter01',
        fullName: 'Demo Waiter',
        role: 'WAITER',
        permissions: [],
        active: true,
        createdAt: '2026-11-01T09:00:00Z',
      },
    };
    expect(toStoredToken(response, 1_000)).toEqual({ accessToken: 'jwt-abc', expiresAt: 3_601_000 });
  });
});

describe('createSessionStorageTokenStore', () => {
  it('stores exactly accessToken and expiresAt, and reads them back', () => {
    const storage = memoryStorage();
    const store = createSessionStorageTokenStore(storage);

    // A value with an extra property: it is a StoredToken, but only the two fields may be stored.
    const token = { accessToken: 'jwt-abc', expiresAt: 5_000, user: { id: 'u-1', role: 'WAITER' } };
    expect(store.write(token)).toBe(true);

    expect(JSON.parse(storage.getItem(TOKEN_STORAGE_KEY)!)).toEqual({ accessToken: 'jwt-abc', expiresAt: 5_000 });
    expect(store.read()).toEqual({ accessToken: 'jwt-abc', expiresAt: 5_000 });
  });

  it('uses sessionStorage by default and never localStorage', () => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    const store = createSessionStorageTokenStore();

    store.write({ accessToken: 'jwt-abc', expiresAt: 5_000 });

    expect(window.sessionStorage.getItem(TOKEN_STORAGE_KEY)).not.toBeNull();
    expect(window.localStorage.length).toBe(0);
    store.clear();
    expect(window.sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it.each([
    ['not JSON', '{'],
    ['null', 'null'],
    ['an empty token', '{"accessToken":"","expiresAt":5000}'],
    ['a string expiry', '{"accessToken":"jwt","expiresAt":"5000"}'],
    ['a missing expiry', '{"accessToken":"jwt"}'],
    ['a null expiry (NaN after JSON)', '{"accessToken":"jwt","expiresAt":null}'],
    ['a negative expiry', '{"accessToken":"jwt","expiresAt":-1}'],
    ['a fractional expiry', '{"accessToken":"jwt","expiresAt":1.5}'],
  ])('reads %s as no token and removes it', (_case, raw) => {
    const storage = memoryStorage();
    storage.setItem(TOKEN_STORAGE_KEY, raw);
    const store = createSessionStorageTokenStore(storage);

    expect(store.read()).toBeNull();
    expect(storage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('returns false and removes the older token when a new one cannot be written', () => {
    const storage = memoryStorage();
    const store = createSessionStorageTokenStore(storage);
    store.write({ accessToken: 'token-a', expiresAt: 5_000 });
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });

    expect(store.write({ accessToken: 'token-b', expiresAt: 9_000 })).toBe(false);

    expect(storage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(createSessionStorageTokenStore(storage).read()).toBeNull();
  });

  it('treats blocked storage as empty and does not throw', () => {
    const blocked = memoryStorage();
    const denied = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    vi.spyOn(blocked, 'getItem').mockImplementation(denied);
    vi.spyOn(blocked, 'setItem').mockImplementation(denied);
    vi.spyOn(blocked, 'removeItem').mockImplementation(denied);
    const store = createSessionStorageTokenStore(blocked);

    expect(store.write({ accessToken: 'jwt', expiresAt: 1 })).toBe(false);
    expect(store.read()).toBeNull();
    expect(() => store.clear()).not.toThrow();
  });
});
