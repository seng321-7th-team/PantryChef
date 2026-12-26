/**
 * Password hashing with scrypt from node:crypto (NFR-17, ADR-006). No NestJS
 * dependency, so the seed script (#150) can import it directly.
 *
 * Stored format (PHC string style, standard base64 without padding):
 *
 *     $scrypt$ln=15,r=8,p=3$<salt>$<hash>
 *
 * `ln` is log2 of the scrypt cost N. verifyPassword reads the parameters from the
 * stored string, so hashes made with other parameters keep working.
 */
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

export interface ScryptParams {
  /** log2 of the CPU and memory cost N. */
  ln: number;
  /** Block size. */
  r: number;
  /** Parallelisation. */
  p: number;
}

export const DEFAULT_SCRYPT_PARAMS: Readonly<ScryptParams> = Object.freeze({ ln: 15, r: 8, p: 3 });

export const SALT_BYTES = 16;
export const KEY_BYTES = 64;
/** Node.js refuses parameter sets that need more memory than this (about 128 * N * r bytes). */
export const MAX_MEMORY_BYTES = 64 * 1024 * 1024;

const LIMITS: Readonly<Record<keyof ScryptParams, readonly [number, number]>> = {
  ln: [10, 20],
  r: [1, 32],
  p: [1, 16],
};
const SALT_BYTES_RANGE = [16, 64] as const;
const KEY_BYTES_RANGE = [32, 64] as const;

const PREFIX = 'scrypt';
const PARAMS_PATTERN = /^ln=(\d{1,2}),r=(\d{1,2}),p=(\d{1,2})$/;
const BASE64_NO_PADDING = /^[A-Za-z0-9+/]+$/;

export interface HashPasswordOptions {
  /**
   * Test-only: cheaper parameters so unit tests stay fast. Production code and the
   * seed script leave this out and get DEFAULT_SCRYPT_PARAMS.
   */
  params?: ScryptParams;
}

function withinLimits(params: ScryptParams): boolean {
  return (Object.keys(LIMITS) as (keyof ScryptParams)[]).every((name) => {
    const [min, max] = LIMITS[name];
    const value = params[name];
    return Number.isInteger(value) && value >= min && value <= max;
  });
}

function deriveKey(password: string, salt: Buffer, keyBytes: number, params: ScryptParams): Promise<Buffer> {
  const options: ScryptOptions = { N: 2 ** params.ln, r: params.r, p: params.p, maxmem: MAX_MEMORY_BYTES };
  return new Promise((resolve, reject) => {
    // Invalid parameters throw synchronously; inside the executor that rejects the promise.
    scrypt(password, salt, keyBytes, options, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

/** Standard base64 (not base64url) with the trailing `=` padding cut off. */
function toBase64(bytes: Buffer): string {
  const padded = bytes.toString('base64');
  let end = padded.length;
  while (padded.endsWith('=', end)) {
    end -= 1;
  }
  return padded.slice(0, end);
}

/** Decodes canonical unpadded base64 only; anything else returns undefined. */
function fromBase64(text: string, [min, max]: readonly [number, number]): Buffer | undefined {
  if (!BASE64_NO_PADDING.test(text)) {
    return undefined;
  }
  const bytes = Buffer.from(text, 'base64');
  if (bytes.length < min || bytes.length > max || toBase64(bytes) !== text) {
    return undefined;
  }
  return bytes;
}

interface ParsedHash {
  params: ScryptParams;
  salt: Buffer;
  key: Buffer;
}

function parse(stored: string): ParsedHash | undefined {
  const parts = stored.split('$');
  if (parts.length !== 5 || parts[0] !== '' || parts[1] !== PREFIX) {
    return undefined;
  }
  const match = PARAMS_PATTERN.exec(parts[2]);
  if (match === null) {
    return undefined;
  }
  const params: ScryptParams = { ln: Number(match[1]), r: Number(match[2]), p: Number(match[3]) };
  const salt = fromBase64(parts[3], SALT_BYTES_RANGE);
  const key = fromBase64(parts[4], KEY_BYTES_RANGE);
  if (!withinLimits(params) || salt === undefined || key === undefined) {
    return undefined;
  }
  return { params, salt, key };
}

/** Hashes a password with a fresh 16-byte random salt. */
export async function hashPassword(password: string, options: HashPasswordOptions = {}): Promise<string> {
  const params = options.params ?? DEFAULT_SCRYPT_PARAMS;
  if (!withinLimits(params)) {
    throw new RangeError('scrypt parameters are outside the supported limits.');
  }
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveKey(password, salt, KEY_BYTES, params);
  return `$${PREFIX}$ln=${params.ln},r=${params.r},p=${params.p}$${toBase64(salt)}$${toBase64(key)}`;
}

/**
 * True when the password matches the stored hash. A malformed stored value, or one
 * whose parameters are out of range, returns false instead of throwing. The hashes
 * are compared in constant time.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (typeof password !== 'string' || typeof stored !== 'string') {
    return false;
  }
  const parsed = parse(stored);
  if (parsed === undefined) {
    return false;
  }
  let derived: Buffer;
  try {
    derived = await deriveKey(password, parsed.salt, parsed.key.length, parsed.params);
  } catch {
    // For example a parameter set that needs more memory than MAX_MEMORY_BYTES.
    return false;
  }
  return timingSafeEqual(derived, parsed.key);
}
