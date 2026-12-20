import { sql } from 'kysely';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DatabaseService } from '../database/database.service';
import { MigrationRunner } from '../database/migrator';
import { NestFactory } from '@nestjs/core';
import { main } from './final-demo-seed';

describe('Final fixture loader startup safeguards', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      FINAL_FIXTURE_ENV: 'jury',
      DATABASE_URL:
        'postgresql://localhost:5432/pantrychef_s4_jury_demo',
      DEMO_SEED_PASSWORD: 'startup-test-only',
    };

    delete process.env.FINAL_TOMATO_OPENING_STOCK;

    jest.spyOn(NestFactory, 'create')
      .mockRejectedValue(new Error('TEST_STARTUP_BOUNDARY'));
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it.each(['0', '-1', '1.5', 'NaN', 'Infinity', '', '9007199254740992'])(
    'rejects invalid opening stock: %s',
    async (value) => {
      process.env.FINAL_TOMATO_OPENING_STOCK = value;

      await expect(main()).rejects.toThrow(
        'Invalid FINAL_TOMATO_OPENING_STOCK',
      );

      expect(NestFactory.create).not.toHaveBeenCalled();
    },
  );

  it('rejects missing E2E opening stock before startup', async () => {
    process.env.FINAL_FIXTURE_ENV = 'e2e';
    process.env.DATABASE_URL =
      'postgresql://localhost:5432/pantrychef_s4_e2e';

    await expect(main()).rejects.toThrow(
      'FINAL_TOMATO_OPENING_STOCK must be explicitly configured for E2E or performance.',
    );

    expect(NestFactory.create).not.toHaveBeenCalled();
  });

  it.each(['', '0', '-1', '1.5', 'NaN', 'Infinity', '9007199254740992'])(
    'rejects invalid E2E opening stock before startup: %s',
    async (value) => {
      process.env.FINAL_FIXTURE_ENV = 'e2e';
      process.env.DATABASE_URL =
        'postgresql://localhost:5432/pantrychef_s4_e2e';
      process.env.FINAL_TOMATO_OPENING_STOCK = value;

      await expect(main()).rejects.toThrow(
        'Invalid FINAL_TOMATO_OPENING_STOCK',
      );

      expect(NestFactory.create).not.toHaveBeenCalled();
    },
  );

  it('rejects missing performance opening stock before startup', async () => {
    process.env.FINAL_FIXTURE_ENV = 'performance';
    process.env.DATABASE_URL =
      'postgresql://localhost:5432/pantrychef_s4_performance';

    await expect(main()).rejects.toThrow(
      'FINAL_TOMATO_OPENING_STOCK must be explicitly configured for E2E or performance.',
    );

    expect(NestFactory.create).not.toHaveBeenCalled();
  });

  it.each(['', '0', '-1', '1.5', 'NaN', 'Infinity', '9007199254740992'])(
    'rejects invalid performance opening stock before startup: %s',
    async (value) => {
      process.env.FINAL_FIXTURE_ENV = 'performance';
      process.env.DATABASE_URL =
        'postgresql://localhost:5432/pantrychef_s4_performance';
      process.env.FINAL_TOMATO_OPENING_STOCK = value;

      await expect(main()).rejects.toThrow(
        'Invalid FINAL_TOMATO_OPENING_STOCK',
      );

      expect(NestFactory.create).not.toHaveBeenCalled();
    },
  );

  it.each(['DATABASE_URL', 'DEMO_SEED_PASSWORD'])(
    'rejects missing required variable: %s',
    async (variable) => {
      delete process.env[variable];

      await expect(main()).rejects.toThrow(
        'must be explicitly configured',
      );

      expect(NestFactory.create).not.toHaveBeenCalled();
    },
  );

  it.each([
    'https://localhost/pantrychef_s4_jury_demo',
    'postgresql://remote.example/pantrychef_s4_jury_demo',
    'postgresql://localhost/pantrychef_s4_jury_demo?ssl=true',
    'postgresql://localhost/pantrychef_s4_jury_demo#fragment',
  ])('rejects unsupported database URL: %s', async (url) => {
    process.env.DATABASE_URL = url;

    await expect(main()).rejects.toThrow(
      'requires a dedicated local PostgreSQL URL',
    );

    expect(NestFactory.create).not.toHaveBeenCalled();
  });

  it('rejects a malformed database URL before startup', async () => {
    process.env.DATABASE_URL = 'not-a-url';

    await expect(main()).rejects.toThrow();
    expect(NestFactory.create).not.toHaveBeenCalled();
  });

  it('rejects a mismatched database before startup', async () => {
    process.env.DATABASE_URL =
      'postgresql://localhost/pantrychef_s4_e2e';

    await expect(main()).rejects.toThrow(
      'Unexpected database for Final fixture environment',
    );

    expect(NestFactory.create).not.toHaveBeenCalled();
  });

  it('rejects an unsupported environment before startup', async () => {
    process.env.FINAL_FIXTURE_ENV = 'production';

    await expect(main()).rejects.toThrow(
      'FINAL_FIXTURE_ENV must be jury, e2e or performance',
    );

    expect(NestFactory.create).not.toHaveBeenCalled();
  });

  it.each([
    ['jury', 'pantrychef_s4_jury_demo', undefined],
    ['e2e', 'pantrychef_s4_e2e', '5000'],
    ['performance', 'pantrychef_s4_performance', '5000'],
  ])(
    'allows valid %s configuration to reach application startup',
    async (environment, database, stock) => {
      process.env.FINAL_FIXTURE_ENV = environment;
      process.env.DATABASE_URL =
        'postgresql://127.0.0.1:5432/' + database;

      if (stock !== undefined) {
        process.env.FINAL_TOMATO_OPENING_STOCK = stock;
      }

      await expect(main()).rejects.toThrow(
        'TEST_STARTUP_BOUNDARY',
      );

      expect(NestFactory.create).toHaveBeenCalledTimes(1);
    },
  );
});


describe('Final fixture loader application lifecycle', () => {
  const originalEnv = process.env;

  const close = jest.fn().mockResolvedValue(undefined);
  const migrateToLatest = jest.fn().mockResolvedValue(undefined);
  const listen = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();

    process.env = {
      ...originalEnv,
      FINAL_FIXTURE_ENV: 'jury',
      DATABASE_URL:
        'postgresql://localhost:5432/pantrychef_s4_jury_demo',
      DEMO_SEED_PASSWORD: 'lifecycle-test-only',
    };

    delete process.env.FINAL_TOMATO_OPENING_STOCK;

    const app = {
      setGlobalPrefix: jest.fn(),
      useGlobalPipes: jest.fn(),
      useGlobalFilters: jest.fn(),
      useGlobalInterceptors: jest.fn(),
      disable: jest.fn(),
      close,
      listen,
      get: jest.fn((provider: unknown) => {
        if (provider === DatabaseService) {
          return { db: {} };
        }

        if (provider === MigrationRunner) {
          return { migrateToLatest };
        }

        throw new Error('Unexpected provider');
      }),
    };

    jest.spyOn(NestFactory, 'create').mockResolvedValue(
      app as unknown as NestExpressApplication,
    );
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  function mockIdentity(rows: { database_name: string }[]) {
    jest.spyOn(Object.getPrototypeOf(sql`SELECT 1`), 'execute')
      .mockResolvedValue({ rows });
  }

  it('rejects a mismatched actual database before migration', async () => {
    mockIdentity([{ database_name: 'pantrychef_s4_e2e' }]);

    await expect(main()).rejects.toThrow(
      'Unexpected database for Final fixture environment',
    );

    expect(migrateToLatest).not.toHaveBeenCalled();
    expect(listen).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('rejects a missing database identity before migration', async () => {
    mockIdentity([]);

    await expect(main()).rejects.toThrow(
      'Unexpected database for Final fixture environment',
    );

    expect(migrateToLatest).not.toHaveBeenCalled();
    expect(listen).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('closes the application if the identity query fails', async () => {
    jest.spyOn(Object.getPrototypeOf(sql`SELECT 1`), 'execute')
      .mockRejectedValue(new Error('Identity query failed'));

    await expect(main()).rejects.toThrow('Identity query failed');

    expect(migrateToLatest).not.toHaveBeenCalled();
    expect(listen).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('closes the application if migration fails', async () => {
    mockIdentity([{ database_name: 'pantrychef_s4_jury_demo' }]);

    migrateToLatest.mockRejectedValueOnce(
      new Error('Migration failed'),
    );

    await expect(main()).rejects.toThrow('Migration failed');

    expect(migrateToLatest).toHaveBeenCalledTimes(1);
    expect(listen).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
