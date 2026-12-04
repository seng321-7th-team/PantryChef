import { DEFAULT_PORT, EnvironmentValidationError, validateEnvironment } from './environment';

const DATABASE_URL = 'postgresql://pantrychef:secret@localhost:5432/pantrychef';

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

describe('validateEnvironment', () => {
  it('accepts a PostgreSQL URL and a port', () => {
    expect(validateEnvironment({ DATABASE_URL, PORT: '3001' })).toEqual({ DATABASE_URL, PORT: 3001 });
  });

  it('accepts the postgres:// scheme and trims whitespace', () => {
    expect(validateEnvironment({ DATABASE_URL: ' postgres://u@db/app ' }).DATABASE_URL).toBe(
      'postgres://u@db/app',
    );
  });

  it.each([undefined, ''])('uses port %p as the default port 8080', (port) => {
    expect(validateEnvironment({ DATABASE_URL, PORT: port }).PORT).toBe(DEFAULT_PORT);
  });

  it('reports a missing DATABASE_URL with an example', () => {
    expect(problemsOf({})).toEqual([expect.stringContaining('DATABASE_URL is required')]);
  });

  it('rejects a DATABASE_URL that is not PostgreSQL', () => {
    expect(problemsOf({ DATABASE_URL: 'mysql://localhost/db' })).toEqual([
      'DATABASE_URL must start with postgres:// or postgresql://.',
    ]);
  });

  it.each(['abc', '0', '65536', '80.5', '-1'])('rejects PORT=%s', (port) => {
    expect(problemsOf({ DATABASE_URL, PORT: port })).toEqual([
      expect.stringContaining('PORT must be an integer between 1 and 65535'),
    ]);
  });

  it('lists every problem in one readable message', () => {
    expect(() => validateEnvironment({ PORT: 'abc' })).toThrow(
      /Invalid environment configuration:\n {2}- DATABASE_URL is required.*\n {2}- PORT must be/s,
    );
  });
});
