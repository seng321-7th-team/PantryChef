import { DEFAULT_SCRYPT_PARAMS, hashPassword, verifyPassword, type HashPasswordOptions } from './password-hash';

const PASSWORD = 'S3cure-Passw0rd';

/** Cheap parameters so the tests stay fast (test-only option). */
const FAST_SCRYPT: HashPasswordOptions = { params: { ln: 10, r: 1, p: 1 } };

/** `$scrypt$ln=..,r=..,p=..$<22 base64 chars: 16-byte salt>$<86 base64 chars: 64-byte key>` */
const FORMAT = /^\$scrypt\$ln=\d+,r=\d+,p=\d+\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{86}$/;

describe('hashPassword and verifyPassword', () => {
  it('uses ln=15, r=8, p=3, a 16-byte salt and a 64-byte key by default', async () => {
    expect(DEFAULT_SCRYPT_PARAMS).toEqual({ ln: 15, r: 8, p: 3 });

    const stored = await hashPassword(PASSWORD);

    expect(stored).toMatch(FORMAT);
    expect(stored.startsWith('$scrypt$ln=15,r=8,p=3$')).toBe(true);
    await expect(verifyPassword(PASSWORD, stored)).resolves.toBe(true);
  });

  it('round-trips with the parameters written in the stored string', async () => {
    const stored = await hashPassword(PASSWORD, FAST_SCRYPT);

    expect(stored).toMatch(/^\$scrypt\$ln=10,r=1,p=1\$/);
    expect(stored).toMatch(FORMAT);
    await expect(verifyPassword(PASSWORD, stored)).resolves.toBe(true);
  });

  it('salts every hash, so the same password gives two different strings', async () => {
    const first = await hashPassword(PASSWORD, FAST_SCRYPT);
    const second = await hashPassword(PASSWORD, FAST_SCRYPT);

    expect(first).not.toBe(second);
    await expect(verifyPassword(PASSWORD, first)).resolves.toBe(true);
    await expect(verifyPassword(PASSWORD, second)).resolves.toBe(true);
  });

  it.each(['s3cure-Passw0rd', 'S3cure-Passw0rd ', '', 'S3cure-Passw0r'])(
    'rejects the wrong password %p',
    async (wrong) => {
      const stored = await hashPassword(PASSWORD, FAST_SCRYPT);
      await expect(verifyPassword(wrong, stored)).resolves.toBe(false);
    },
  );

  it('handles non-ASCII passwords as UTF-8', async () => {
    const stored = await hashPassword('şifre-Çok-Güçlü', FAST_SCRYPT);
    await expect(verifyPassword('şifre-Çok-Güçlü', stored)).resolves.toBe(true);
    await expect(verifyPassword('sifre-Cok-Guclu', stored)).resolves.toBe(false);
  });

  it('refuses to hash with parameters outside the limits', async () => {
    await expect(hashPassword(PASSWORD, { params: { ln: 9, r: 1, p: 1 } })).rejects.toThrow(RangeError);
    await expect(hashPassword(PASSWORD, { params: { ln: 10, r: 0, p: 1 } })).rejects.toThrow(RangeError);
  });

  describe('a malformed or out-of-range stored value returns false without throwing', () => {
    let valid: string;
    let salt: string;
    let key: string;

    beforeAll(async () => {
      valid = await hashPassword(PASSWORD, FAST_SCRYPT);
      [, , , salt, key] = valid.split('$');
    });

    it.each([
      ['an empty string', () => ''],
      ['plain text', () => PASSWORD],
      ['another scheme', () => `$bcrypt$ln=10,r=1,p=1$${salt}$${key}`],
      ['a missing part', () => `$scrypt$ln=10,r=1,p=1$${salt}`],
      ['an extra part', () => `${valid}$x`],
      ['no leading $', () => valid.slice(1)],
      ['parameters in another order', () => `$scrypt$r=1,ln=10,p=1$${salt}$${key}`],
      ['ln below 10', () => `$scrypt$ln=9,r=1,p=1$${salt}$${key}`],
      ['ln above 20', () => `$scrypt$ln=21,r=1,p=1$${salt}$${key}`],
      ['r of 0', () => `$scrypt$ln=10,r=0,p=1$${salt}$${key}`],
      ['r above 32', () => `$scrypt$ln=10,r=33,p=1$${salt}$${key}`],
      ['p above 16', () => `$scrypt$ln=10,r=1,p=17$${salt}$${key}`],
      ['a salt shorter than 16 bytes', () => `$scrypt$ln=10,r=1,p=1$${salt.slice(0, 20)}$${key}`],
      ['a hash shorter than 32 bytes', () => `$scrypt$ln=10,r=1,p=1$${salt}$${key.slice(0, 40)}`],
      ['padded base64', () => `$scrypt$ln=10,r=1,p=1$${salt}==$${key}`],
      ['base64url characters', () => `$scrypt$ln=10,r=1,p=1$${salt.replace(/[+/]/g, '-')}_A$${key}`],
      ['non-base64 characters', () => `$scrypt$ln=10,r=1,p=1$${salt}$${key.slice(0, -1)}!`],
      ['a parameter set over the memory limit', () => `$scrypt$ln=20,r=32,p=1$${salt}$${key}`],
    ])('%s', async (_name, stored) => {
      await expect(verifyPassword(PASSWORD, stored())).resolves.toBe(false);
    });

    it('a non-string value', async () => {
      await expect(verifyPassword(PASSWORD, undefined as unknown as string)).resolves.toBe(false);
      await expect(verifyPassword(undefined as unknown as string, valid)).resolves.toBe(false);
    });
  });
});

describe('stored hashes pinned before the base64 padding trim changed (#292)', () => {
  const PINNED_PASSWORD = 'Pinned-Hash-Vector-292';

  /**
   * Made once by hashPassword with the default parameters (16-byte salt and 64-byte key, so two
   * `=` were trimmed from each):
   * node -e "require('./dist/auth/password-hash.js').hashPassword('Pinned-Hash-Vector-292').then((s) => console.log(s))"
   */
  const PINNED_DEFAULT =
    '$scrypt$ln=15,r=8,p=3$QnC47XfVMCcGG2yjhO+71g$dNQNnW6goQn5FqLZ3DNMfkPa7OtcaEBwcLm4kHlA328rz1sl8SHTaFb2wd2/xef9thV037TB/22g+s+EyqWkKg';

  /**
   * Made once with node:crypto scrypt (N=1024, r=1, p=1): an 18-byte salt (no padding) and a 32-byte
   * key (one `=` trimmed), both within the lengths verifyPassword accepts.
   */
  const PINNED_SHORT_KEY = '$scrypt$ln=10,r=1,p=1$HMt6wO1gsoqYy67Okp01atN0$1yeCAS4cOCS0R5EJhw8OwqDrsHITwL5CQts5UKladvE';

  it.each([
    ['default parameters', PINNED_DEFAULT],
    ['an 18-byte salt and a 32-byte key', PINNED_SHORT_KEY],
  ])('verifies the pinned hash with %s', async (_name, stored) => {
    await expect(verifyPassword(PINNED_PASSWORD, stored)).resolves.toBe(true);
    await expect(verifyPassword('pinned-hash-vector-292', stored)).resolves.toBe(false);
  });

  it('writes the salt and the hash as base64 without "=" padding', async () => {
    const [, , , salt, key] = (await hashPassword(PASSWORD, FAST_SCRYPT)).split('$');

    // 16 and 64 bytes are 24 and 88 base64 characters with two "=" each.
    expect(salt).toHaveLength(22);
    expect(key).toHaveLength(86);
    expect(salt).not.toContain('=');
    expect(key).not.toContain('=');
  });
});
