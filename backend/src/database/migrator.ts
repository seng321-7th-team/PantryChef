import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect } from 'node:util';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Kysely } from 'kysely';
// Since Kysely 0.29 the migration API lives in its own entry point.
import {
  Migrator,
  type Migration,
  type MigrationProvider,
  type MigrationResultSet,
} from 'kysely/migration';
import { compareCodeUnits } from '../common/sort/compare-code-units';
import { KYSELY } from './database.constants';
import type { Database } from './database.types';

/**
 * Migration files live in src/database/migrations and are compiled to
 * dist/database/migrations, which is where they are loaded from.
 */
export const MIGRATIONS_FOLDER = join(__dirname, 'migrations');

// ---------- Loading migration files ----------

export interface MigrationFileSystem {
  isDirectory(path: string): Promise<boolean>;
  readdir(path: string): Promise<string[]>;
  importModule(path: string): Promise<unknown>;
}

export const nodeFileSystem: MigrationFileSystem = {
  isDirectory: (path) =>
    stat(path).then(
      (stats) => stats.isDirectory(),
      () => false,
    ),
  readdir: (path) => readdir(path),
  // import() needs a file:// URL; a plain Windows path such as C:\... is rejected.
  importModule: (path) => import(pathToFileURL(path).href),
};

/** Compiled migration files only; `.d.ts` and `.js.map` are skipped by the suffix check. */
const MIGRATION_FILE = /^(?!.*\.d\.ts$).+\.js$/;

function asMigration(module: unknown, fileName: string): Migration {
  const candidates = [module, (module as { default?: unknown } | null)?.default];
  const migration = candidates.find(
    (candidate): candidate is Migration =>
      typeof (candidate as Partial<Migration> | null)?.up === 'function',
  );
  if (migration === undefined) {
    throw new Error(`Migration ${fileName} must export an "up" function.`);
  }
  return migration;
}

/**
 * Loads compiled migrations from a folder. A missing or empty folder means
 * "no migrations" rather than an error, so the API also starts before the
 * first migration exists. Kysely runs migrations in alphabetical order of
 * their names (file name without `.js`), hence the timestamp prefix.
 */
export class FolderMigrationProvider implements MigrationProvider {
  constructor(
    private readonly folder: string,
    private readonly fs: MigrationFileSystem = nodeFileSystem,
  ) {}

  async getMigrations(): Promise<Record<string, Migration>> {
    if (!(await this.fs.isDirectory(this.folder))) {
      return {};
    }
    const files = (await this.fs.readdir(this.folder))
      .filter((fileName) => MIGRATION_FILE.test(fileName))
      .sort(compareCodeUnits);

    const migrations: Record<string, Migration> = {};
    for (const fileName of files) {
      const module = await this.fs.importModule(join(this.folder, fileName));
      migrations[fileName.replace(/\.js$/, '')] = asMigration(module, fileName);
    }
    return migrations;
  }
}

// ---------- Running migrations ----------

type MigrationLogger = Pick<Logger, 'log' | 'error'>;

/** Logs each result and throws if a migration failed. Kysely has already rolled it back. */
export function reportMigrationResult(
  { error, results }: MigrationResultSet,
  logger: MigrationLogger,
): void {
  for (const result of results ?? []) {
    if (result.status === 'Success') {
      logger.log(`Migration "${result.migrationName}" applied.`);
    } else if (result.status === 'Error') {
      logger.error(`Migration "${result.migrationName}" failed.`);
    }
  }
  if (error !== undefined) {
    const text = typeof error === 'string' ? error : inspect(error);
    throw error instanceof Error ? error : new Error(`Migration failed: ${text}`);
  }
  if (results?.length === 0) {
    logger.log('Database schema is up to date; no pending migrations.');
  }
}

/** Applies pending migrations; called from main.ts before the API starts listening. */
@Injectable()
export class MigrationRunner {
  private readonly logger = new Logger(MigrationRunner.name);

  constructor(@Inject(KYSELY) private readonly db: Kysely<Database>) {}

  createMigrator(folder: string = MIGRATIONS_FOLDER): Migrator {
    return new Migrator({ db: this.db, provider: new FolderMigrationProvider(folder) });
  }

  async migrateToLatest(migrator: Migrator = this.createMigrator()): Promise<void> {
    this.logger.log('Applying database migrations...');
    reportMigrationResult(await migrator.migrateToLatest(), this.logger);
  }
}
