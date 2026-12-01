/**
 * Environment variables read by the API. Validated once at startup so that a
 * missing or malformed value stops the process with a readable message instead
 * of failing later on the first request.
 */
export interface EnvironmentVariables {
  DATABASE_URL: string;
  PORT: number;
}

export const DEFAULT_PORT = 8080;

const POSTGRES_URL = /^postgres(ql)?:\/\/.+/;

export class EnvironmentValidationError extends Error {
  constructor(readonly problems: string[]) {
    super(
      `Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}\n` +
        'See backend/README.md (Getting started) for the required variables.',
    );
    this.name = 'EnvironmentValidationError';
  }
}

function readPort(raw: unknown, problems: string[]): number {
  if (raw === undefined || raw === '') {
    return DEFAULT_PORT;
  }
  const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  const port = Number(text);
  if (!/^\d+$/.test(text) || port < 1 || port > 65535) {
    problems.push(`PORT must be an integer between 1 and 65535 (got "${text}").`);
  }
  return port;
}

/** Used as the `validate` function of `ConfigModule.forRoot()`. */
export function validateEnvironment(raw: Record<string, unknown>): EnvironmentVariables {
  const problems: string[] = [];

  const databaseUrl = typeof raw.DATABASE_URL === 'string' ? raw.DATABASE_URL.trim() : '';
  if (databaseUrl === '') {
    problems.push(
      'DATABASE_URL is required, for example postgresql://user:password@localhost:5432/pantrychef.',
    );
  } else if (!POSTGRES_URL.test(databaseUrl)) {
    problems.push('DATABASE_URL must start with postgres:// or postgresql://.');
  }

  const port = readPort(raw.PORT, problems);

  if (problems.length > 0) {
    throw new EnvironmentValidationError(problems);
  }
  return { DATABASE_URL: databaseUrl, PORT: port };
}
