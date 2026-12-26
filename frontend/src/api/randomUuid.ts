/** The part of `Crypto` that `randomUuid` reads. */
export interface UuidCrypto {
  randomUUID?: () => string;
  getRandomValues: (array: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>;
}

/**
 * A random UUID version 4 (RFC 4122), 36 characters, for example the `Idempotency-Key` header (8-64
 * characters in the API contract) and the ids of the sample-data services.
 *
 * `crypto.randomUUID()` exists only in a secure context: HTTPS, `http://localhost` and
 * `http://127.0.0.1`. On `http://<IP of the PC>`, which another device on the same network opens, the
 * browser does not have it and the call throws before any request is sent (#259). `getRandomValues()`
 * has no such limit, so it builds the same format when `randomUUID` is missing.
 */
export function randomUuid(source: UuidCrypto = globalThis.crypto): string {
  if (typeof source.randomUUID === 'function') return source.randomUUID();
  const bytes = source.getRandomValues(new Uint8Array(16));
  // Version 4 in the high nibble of byte 6, variant 10xx in the two high bits of byte 8.
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
