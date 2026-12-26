import { afterEach, describe, expect, it, vi } from 'vitest';
import { randomUuid, type UuidCrypto } from './randomUuid';

// randomUuid builds the Idempotency-Key and the sample-data ids. crypto.randomUUID() is missing on
// http://<IP> (no secure context), so the fallback from getRandomValues must give the same format (#259).

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** A crypto without randomUUID whose random bytes come from `fill`. */
function withoutRandomUuid(fill: (bytes: Uint8Array<ArrayBuffer>) => void = (bytes) => globalThis.crypto.getRandomValues(bytes)): UuidCrypto {
  return {
    getRandomValues: (bytes) => {
      fill(bytes);
      return bytes;
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('randomUuid', () => {
  it('uses crypto.randomUUID when it exists, as a method call on that crypto', () => {
    const source = {
      randomUUID(this: unknown) {
        return this === source ? '11111111-2222-4333-8444-555555555555' : 'wrong this';
      },
      getRandomValues: vi.fn(),
    };

    expect(randomUuid(source)).toBe('11111111-2222-4333-8444-555555555555');
    expect(source.getRandomValues).not.toHaveBeenCalled();
  });

  it('builds a version 4 UUID from getRandomValues when randomUUID is not available', () => {
    const id = randomUuid(withoutRandomUuid());

    expect(id).toMatch(UUID_V4);
    // The contract accepts an Idempotency-Key of 8 to 64 characters.
    expect(id.length).toBeGreaterThanOrEqual(8);
    expect(id.length).toBeLessThanOrEqual(64);
  });

  it('sets the version and variant bits and keeps every other bit of the random bytes', () => {
    expect(randomUuid(withoutRandomUuid((bytes) => bytes.fill(0x00)))).toBe('00000000-0000-4000-8000-000000000000');
    expect(randomUuid(withoutRandomUuid((bytes) => bytes.fill(0xff)))).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
    expect(randomUuid(withoutRandomUuid((bytes) => bytes.set(Array.from({ length: 16 }, (_, i) => i + 1))))).toBe(
      '01020304-0506-4708-890a-0b0c0d0e0f10',
    );
  });

  it('gives a different value on every call', () => {
    const source = withoutRandomUuid();
    const ids = new Set(Array.from({ length: 1000 }, () => randomUuid(source)));

    expect(ids.size).toBe(1000);
  });

  it('reads the global crypto when it is called, so a page without randomUUID still gets a key', () => {
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array<ArrayBuffer>) => real.getRandomValues(bytes) });

    expect(globalThis.crypto.randomUUID).toBeUndefined();
    expect(randomUuid()).toMatch(UUID_V4);
  });
});
