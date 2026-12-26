import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_JWT_EXPIRES_IN_SECONDS,
  DEFAULT_PORT,
  EnvironmentValidationError,
  validateEnvironment,
} from './environment';

const DATABASE_URL = 'postgresql://pantrychef:secret@localhost:5432/pantrychef';
/** Exactly 32 ASCII characters, so exactly 32 bytes. */
const JWT_SECRET = 'unit-test-jwt-secret-32-bytes-ok';
const VALID = { DATABASE_URL, JWT_SECRET };

function problemsOf(raw: Record<string, unknown>): string[] {
  try {
    validateEnvironment(raw);
  } catch (error) {
    if (error instanceof EnvironmentValidationError) {
      return error.problems;
    }
    throw error;
  }
  throw new Error('expected validation to fail');
}

function errorOf(raw: Record<string, unknown>): EnvironmentValidationError {
  try {
    validateEnvironment(raw);
  } catch (error) {
    if (error instanceof EnvironmentValidationError) {
      return error;
    }
    throw error;
  }
  throw new Error('expected validation to fail');
}

describe('validateEnvironment', () => {
  it('accepts a PostgreSQL URL, a port and a JWT secret', () => {
    expect(validateEnvironment({ ...VALID, PORT: '3001' })).toEqual({
      DATABASE_URL,
      PORT: 3001,
      JWT_SECRET,
      JWT_EXPIRES_IN_SECONDS: 3600,
    });
  });

  it('accepts the postgres:// scheme and trims whitespace', () => {
    expect(validateEnvironment({ ...VALID, DATABASE_URL: ' postgres://u@db/app ' }).DATABASE_URL).toBe(
      'postgres://u@db/app',
    );
  });

  it.each([undefined, ''])('uses port %p as the default port 8080', (port) => {
    expect(validateEnvironment({ ...VALID, PORT: port }).PORT).toBe(DEFAULT_PORT);
  });

  it('reports a missing DATABASE_URL with an example', () => {
    expect(problemsOf({ JWT_SECRET })).toEqual([expect.stringContaining('DATABASE_URL is required')]);
  });

  it('rejects a DATABASE_URL that is not PostgreSQL', () => {
    expect(problemsOf({ ...VALID, DATABASE_URL: 'mysql://localhost/db' })).toEqual([
      'DATABASE_URL must start with postgres:// or postgresql://.',
    ]);
  });

  it.each(['abc', '0', '65536', '80.5', '-1'])('rejects PORT=%s', (port) => {
    expect(problemsOf({ ...VALID, PORT: port })).toEqual([
      expect.stringContaining('PORT must be an integer between 1 and 65535'),
    ]);
  });

  it('lists every problem in one readable message', () => {
    expect(() => validateEnvironment({ PORT: 'abc' })).toThrow(
      /Invalid environment configuration:\n {2}- DATABASE_URL is required.*\n {2}- PORT must be.*\n {2}- JWT_SECRET is required/s,
    );
  });

  describe('JWT_SECRET', () => {
    it('is required and has no default', () => {
      expect(problemsOf({ DATABASE_URL })).toEqual([
        'JWT_SECRET is required: a random value of at least 32 bytes. There is no default.',
      ]);
    });

    it.each(['', '   ', '\t\n'])('rejects an empty or blank value %p', (value) => {
      expect(problemsOf({ DATABASE_URL, JWT_SECRET: value })).toEqual([
        expect.stringContaining('JWT_SECRET is required'),
      ]);
    });

    it('rejects a value of 31 bytes', () => {
      expect(problemsOf({ DATABASE_URL, JWT_SECRET: 'a'.repeat(31) })).toEqual([
        'JWT_SECRET must be at least 32 bytes long (UTF-8).',
      ]);
    });

    it('accepts a value of exactly 32 bytes', () => {
      expect(validateEnvironment({ DATABASE_URL, JWT_SECRET: 'a'.repeat(32) }).JWT_SECRET).toBe('a'.repeat(32));
    });

    it('measures the length after trimming', () => {
      expect(problemsOf({ DATABASE_URL, JWT_SECRET: ` ${'a'.repeat(31)} ` })).toEqual([
        expect.stringContaining('at least 32 bytes'),
      ]);
      expect(validateEnvironment({ DATABASE_URL, JWT_SECRET: ` ${'a'.repeat(32)} ` }).JWT_SECRET).toBe('a'.repeat(32));
    });

    it('counts UTF-8 bytes, not characters', () => {
      // "ş" is one character but two bytes in UTF-8.
      expect('ş'.repeat(16)).toHaveLength(16);
      expect(validateEnvironment({ DATABASE_URL, JWT_SECRET: 'ş'.repeat(16) }).JWT_SECRET).toBe('ş'.repeat(16));
      expect(problemsOf({ DATABASE_URL, JWT_SECRET: 'ş'.repeat(15) })).toEqual([
        'JWT_SECRET must be at least 32 bytes long (UTF-8).',
      ]);
    });

    it.each(['a'.repeat(31), 'Sup3r-Secr3t-Value', 'ş'.repeat(15)])(
      'never puts the value or a part of it in the error message (%#)',
      (value) => {
        const error = errorOf({ DATABASE_URL, JWT_SECRET: value });
        expect(error.message).toContain('JWT_SECRET');
        for (const part of [value, value.slice(0, 4), value.slice(-4)]) {
          expect(error.message).not.toContain(part);
          expect(error.problems.join('\n')).not.toContain(part);
        }
      },
    );
  });

  describe('values from files (docker compose)', () => {
    let folder: string;
    const path = (name: string): string => join(folder, name);

    beforeAll(() => {
      folder = mkdtempSync(join(tmpdir(), 'pantrychef-env-'));
      writeFileSync(path('database_url'), `${DATABASE_URL}\n`);
      writeFileSync(path('jwt_secret'), JWT_SECRET);
      writeFileSync(path('short'), 'too-short');
    });

    afterAll(() => {
      rmSync(folder, { recursive: true, force: true });
    });

    it('reads DATABASE_URL and JWT_SECRET from their _FILE variables', () => {
      expect(
        validateEnvironment({
          DATABASE_URL_FILE: path('database_url'),
          JWT_SECRET: '',
          JWT_SECRET_FILE: path('jwt_secret'),
        }),
      ).toMatchObject({ DATABASE_URL, JWT_SECRET });
    });

    it('applies the same rules to a value from a file', () => {
      expect(problemsOf({ DATABASE_URL, JWT_SECRET_FILE: path('short') })).toEqual([
        'JWT_SECRET must be at least 32 bytes long (UTF-8).',
      ]);
    });

    it('reports a file that cannot be read', () => {
      expect(
        problemsOf({ DATABASE_URL_FILE: path('missing'), JWT_SECRET_FILE: path('missing') }),
      ).toEqual([
        'DATABASE_URL_FILE points to a file that cannot be read.',
        'JWT_SECRET_FILE points to a file that cannot be read.',
      ]);
    });
  });

  describe('JWT_EXPIRES_IN_SECONDS', () => {
    it.each([undefined, ''])('defaults to 3600 when it is %p', (value) => {
      expect(validateEnvironment({ ...VALID, JWT_EXPIRES_IN_SECONDS: value }).JWT_EXPIRES_IN_SECONDS).toBe(
        DEFAULT_JWT_EXPIRES_IN_SECONDS,
      );
      expect(DEFAULT_JWT_EXPIRES_IN_SECONDS).toBe(3600);
    });

    it.each([
      ['1', 1],
      ['900', 900],
      ['3600', 3600],
    ])('accepts %s', (value, seconds) => {
      expect(validateEnvironment({ ...VALID, JWT_EXPIRES_IN_SECONDS: value }).JWT_EXPIRES_IN_SECONDS).toBe(seconds);
    });

    it.each(['0', '3601', 'abc', '1.5', '-60', '1e3'])('rejects %s', (value) => {
      expect(problemsOf({ ...VALID, JWT_EXPIRES_IN_SECONDS: value })).toEqual([
        expect.stringContaining('JWT_EXPIRES_IN_SECONDS must be an integer between 1 and 3600'),
      ]);
    });
  });
});
