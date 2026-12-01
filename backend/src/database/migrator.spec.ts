import { join, sep } from 'node:path';
import { Logger } from '@nestjs/common';
import type { Migration, MigrationResultSet, Migrator } from 'kysely/migration';
import { reachableKysely } from '../../test/support/fake-kysely';
import {
  FolderMigrationProvider,
  MIGRATIONS_FOLDER,
  MigrationFileSystem,
  MigrationRunner,
  nodeFileSystem,
  reportMigrationResult,
} from './migrator';

const FOLDER = join('dist', 'database', 'migrations');
const up = () => Promise.resolve();

function fakeFs(files: string[] | undefined, modules: Record<string, unknown> = {}): MigrationFileSystem {
  return {
    isDirectory: () => Promise.resolve(files !== undefined),
    readdir: () => Promise.resolve(files ?? []),
    importModule: (path) => Promise.resolve(modules[path]),
  };
}

function fakeLogger() {
  return { log: jest.fn(), error: jest.fn() };
}

describe('MIGRATIONS_FOLDER', () => {
  it('is the migrations folder next to this file (src/database/migrations, dist/database/migrations)', () => {
    expect(MIGRATIONS_FOLDER.endsWith(`${sep}${join('database', 'migrations')}`)).toBe(true);
  });
});

describe('FolderMigrationProvider', () => {
  it('returns no migrations when the folder does not exist', async () => {
    await expect(new FolderMigrationProvider(FOLDER, fakeFs(undefined)).getMigrations()).resolves.toEqual({});
  });

  it('returns no migrations when the folder holds only .gitkeep', async () => {
    await expect(new FolderMigrationProvider(FOLDER, fakeFs(['.gitkeep'])).getMigrations()).resolves.toEqual({});
  });

  it('loads compiled .js files only, named without the extension, in alphabetical order', async () => {
    const first: Migration = { up };
    const second: Migration = { up };
    const fs = fakeFs(
      [
        '202612050900_second.js',
        '202612011200_first.js',
        '202612011200_first.js.map',
        '202612011200_first.d.ts',
        '.gitkeep',
      ],
      {
        [join(FOLDER, '202612011200_first.js')]: first,
        [join(FOLDER, '202612050900_second.js')]: second,
      },
    );

    const migrations = await new FolderMigrationProvider(FOLDER, fs).getMigrations();

    expect(Object.keys(migrations)).toEqual(['202612011200_first', '202612050900_second']);
    expect(migrations['202612011200_first']).toBe(first);
  });

  it('accepts a migration exported as default (ES module interop)', async () => {
    const migration: Migration = { up };
    const fs = fakeFs(['202612011200_init.js'], {
      [join(FOLDER, '202612011200_init.js')]: { default: migration },
    });

    await expect(new FolderMigrationProvider(FOLDER, fs).getMigrations()).resolves.toEqual({
      '202612011200_init': migration,
    });
  });

  it('rejects a file without an up function', async () => {
    const fs = fakeFs(['202612011200_broken.js'], {
      [join(FOLDER, '202612011200_broken.js')]: { down: up },
    });

    await expect(new FolderMigrationProvider(FOLDER, fs).getMigrations()).rejects.toThrow(
      'Migration 202612011200_broken.js must export an "up" function.',
    );
  });

  it('checks folders on the real file system', async () => {
    await expect(nodeFileSystem.isDirectory(join(__dirname, 'no-such-folder'))).resolves.toBe(false);
    await expect(nodeFileSystem.isDirectory(__dirname)).resolves.toBe(true);
  });

  it('finds no migrations in the real src/database/migrations folder yet', async () => {
    await expect(new FolderMigrationProvider(MIGRATIONS_FOLDER).getMigrations()).resolves.toEqual({});
  });
});

describe('reportMigrationResult', () => {
  it('says the schema is up to date when nothing was pending', () => {
    const logger = fakeLogger();
    reportMigrationResult({ results: [] }, logger);
    expect(logger.log).toHaveBeenCalledWith('Database schema is up to date; no pending migrations.');
  });

  it('logs every applied migration', () => {
    const logger = fakeLogger();
    reportMigrationResult(
      {
        results: [
          { migrationName: '202612011200_a', direction: 'Up', status: 'Success' },
          { migrationName: '202612011300_b', direction: 'Up', status: 'Success' },
        ],
      },
      logger,
    );
    expect(logger.log).toHaveBeenCalledWith('Migration "202612011200_a" applied.');
    expect(logger.log).toHaveBeenCalledWith('Migration "202612011300_b" applied.');
  });

  it('logs the failed migration and rethrows its error', () => {
    const logger = fakeLogger();
    const failure = new Error('syntax error at or near "TABEL"');
    const result: MigrationResultSet = {
      error: failure,
      results: [
        { migrationName: '202612011200_a', direction: 'Up', status: 'Error' },
        { migrationName: '202612011300_b', direction: 'Up', status: 'NotExecuted' },
      ],
    };

    expect(() => reportMigrationResult(result, logger)).toThrow(failure);
    expect(logger.error).toHaveBeenCalledWith('Migration "202612011200_a" failed.');
  });

  it('wraps a non-Error failure (for example a lock or connection problem)', () => {
    expect(() => reportMigrationResult({ error: 'lock timeout' }, fakeLogger())).toThrow(
      'Migration failed: lock timeout',
    );
  });
});

describe('MigrationRunner', () => {
  beforeEach(() => jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it('runs the migrator and succeeds when there are no migrations', async () => {
    const migrateToLatest = jest.fn<Promise<MigrationResultSet>, []>().mockResolvedValue({ results: [] });
    const runner = new MigrationRunner(reachableKysely());

    await expect(runner.migrateToLatest({ migrateToLatest } as unknown as Migrator)).resolves.toBeUndefined();
    expect(migrateToLatest).toHaveBeenCalledTimes(1);
  });

  it('fails startup when a migration fails', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const migrateToLatest = jest.fn().mockResolvedValue({ error: new Error('boom'), results: [] });
    const runner = new MigrationRunner(reachableKysely());

    await expect(runner.migrateToLatest({ migrateToLatest } as unknown as Migrator)).rejects.toThrow('boom');
  });

  it('creates a Kysely migrator over the folder provider', () => {
    const migrator = new MigrationRunner(reachableKysely()).createMigrator(join(__dirname, 'no-such-folder'));
    expect(typeof migrator.migrateToLatest).toBe('function');
  });
});
