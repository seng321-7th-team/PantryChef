import { readVariableOrFile } from './file-variable';

/**
 * Environment variables read by the API. Validated once at startup so that a
 * missing or malformed value stops the process with a readable message instead
 * of failing later on the first request.
 */
export interface EnvironmentVariables {
  DATABASE_URL: string;
  PORT: number;
  /** HS256 signing key for access tokens (ADR-006). Required; there is no default. */
  JWT_SECRET: string;
  /** Access token lifetime in seconds, at most one hour (NFR-17). */
  JWT_EXPIRES_IN_SECONDS: number;
}

export const DEFAULT_PORT = 8080;

/** Minimum JWT_SECRET length in bytes (UTF-8), the size of an HS256 key. */
export const MIN_JWT_SECRET_BYTES = 32;

/** NFR-17: access tokens expire within at most one hour. */
export const MAX_JWT_EXPIRES_IN_SECONDS = 3600;
export const DEFAULT_JWT_EXPIRES_IN_SECONDS = MAX_JWT_EXPIRES_IN_SECONDS;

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

/** True when the value is long enough to sign tokens; length is measured in UTF-8 bytes. */
export function isStrongJwtSecret(value: string): boolean {
  return Buffer.byteLength(value, 'utf8') >= MIN_JWT_SECRET_BYTES;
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

/** Trimmed value from the variable or its `_FILE`, or null when the file cannot be read. */
function readText(raw: Record<string, unknown>, name: string, problems: string[]): string | null {
  try {
    return readVariableOrFile(raw, name).trim();
  } catch {
    problems.push(`${name}_FILE points to a file that cannot be read.`);
    return null;
  }
}

/**
 * Messages name the variable and the rule only. They never repeat the value or
 * any part of it, so a misconfigured secret does not end up in logs.
 */
function readJwtSecret(raw: Record<string, unknown>, problems: string[]): string {
  const secret = readText(raw, 'JWT_SECRET', problems);
  if (secret === null) {
    return '';
  }
  if (secret === '') {
    problems.push(
      `JWT_SECRET is required: a random value of at least ${MIN_JWT_SECRET_BYTES} bytes. ` +
        'There is no default.',
    );
  } else if (!isStrongJwtSecret(secret)) {
    problems.push(`JWT_SECRET must be at least ${MIN_JWT_SECRET_BYTES} bytes long (UTF-8).`);
  }
  return secret;
}

function readJwtExpiresIn(raw: unknown, problems: string[]): number {
  if (raw === undefined || raw === '') {
    return DEFAULT_JWT_EXPIRES_IN_SECONDS;
  }
  const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  const seconds = Number(text);
  if (!/^\d+$/.test(text) || seconds < 1 || seconds > MAX_JWT_EXPIRES_IN_SECONDS) {
    problems.push(
      `JWT_EXPIRES_IN_SECONDS must be an integer between 1 and ${MAX_JWT_EXPIRES_IN_SECONDS} ` +
        `(NFR-17) (got "${text}").`,
    );
  }
  return seconds;
}

/** Used as the `validate` function of `ConfigModule.forRoot()`. */
export function validateEnvironment(raw: Record<string, unknown>): EnvironmentVariables {
  const problems: string[] = [];

  const databaseUrl = readText(raw, 'DATABASE_URL', problems);
  if (databaseUrl === '') {
    problems.push(
      'DATABASE_URL is required, for example postgresql://user:password@localhost:5432/pantrychef.',
    );
  } else if (databaseUrl !== null && !POSTGRES_URL.test(databaseUrl)) {
    problems.push('DATABASE_URL must start with postgres:// or postgresql://.');
  }

  const port = readPort(raw.PORT, problems);
  const jwtSecret = readJwtSecret(raw, problems);
  const jwtExpiresIn = readJwtExpiresIn(raw.JWT_EXPIRES_IN_SECONDS, problems);

  if (problems.length > 0) {
    throw new EnvironmentValidationError(problems);
  }
  return {
    DATABASE_URL: databaseUrl ?? '',
    PORT: port,
    JWT_SECRET: jwtSecret,
    JWT_EXPIRES_IN_SECONDS: jwtExpiresIn,
  };
}
