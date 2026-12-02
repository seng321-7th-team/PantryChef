/**
 * The API must not start without a usable JWT_SECRET (ADR-006, NFR-17). ConfigModule
 * validates the environment while app.module is being loaded, so each case loads
 * AppModule again in an isolated module registry with the environment it needs.
 */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

interface StartupResult {
  error: unknown;
  EnvironmentValidationError: new (...args: never[]) => Error;
}

/** Loads AppModule from scratch and compiles it, as NestFactory.create does in main.ts. */
async function compileFreshAppModule(): Promise<StartupResult> {
  let result: StartupResult | undefined;
  await jest.isolateModulesAsync(async () => {
    const { Test } = jest.requireActual<typeof import('@nestjs/testing')>('@nestjs/testing');
    const environment = jest.requireActual<typeof import('../src/config/environment')>('../src/config/environment');
    const { AppModule } = jest.requireActual<typeof import('../src/app.module')>('../src/app.module');

    const error = await Test.createTestingModule({ imports: [AppModule] })
      .compile()
      .then(async (moduleRef) => {
        await moduleRef.close();
        return undefined;
      })
      .catch((e: unknown) => e);
    result = { error, EnvironmentValidationError: environment.EnvironmentValidationError };
  });
  if (result === undefined) {
    throw new Error('isolateModulesAsync did not run');
  }
  return result;
}

describe('API start-up', () => {
  const savedSecret = process.env.JWT_SECRET;
  const savedCwd = process.cwd();
  let sandbox: string;

  beforeEach(() => {
    // ConfigModule also reads ./.env and ../.env. Run from an empty folder so a
    // developer's backend/.env cannot supply JWT_SECRET to these tests.
    sandbox = mkdtempSync(join(tmpdir(), 'pantrychef-startup-'));
    const cwd = join(sandbox, 'backend');
    mkdirSync(cwd);
    process.chdir(cwd);
  });

  afterEach(() => {
    process.chdir(savedCwd);
    rmSync(sandbox, { recursive: true, force: true });
    if (savedSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = savedSecret;
    }
  });

  it('fails when JWT_SECRET is not set', async () => {
    delete process.env.JWT_SECRET;

    const { error, EnvironmentValidationError } = await compileFreshAppModule();

    expect(error).toBeInstanceOf(EnvironmentValidationError);
    expect((error as Error).message).toContain('JWT_SECRET is required');
  });

  it('fails when JWT_SECRET is 31 bytes long, without printing the value', async () => {
    const tooShort = 'k'.repeat(31);
    process.env.JWT_SECRET = tooShort;

    const { error, EnvironmentValidationError } = await compileFreshAppModule();

    expect(error).toBeInstanceOf(EnvironmentValidationError);
    expect((error as Error).message).toContain('JWT_SECRET must be at least 32 bytes long');
    expect((error as Error).message).not.toContain(tooShort.slice(0, 8));
  });

  it('starts with a 32-byte JWT_SECRET (control case)', async () => {
    process.env.JWT_SECRET = 'k'.repeat(32);

    const { error } = await compileFreshAppModule();

    expect(error).toBeUndefined();
  });
});
