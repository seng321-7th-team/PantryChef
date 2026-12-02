import { FolderMigrationProvider, MIGRATIONS_FOLDER, nodeFileSystem, type MigrationFileSystem } from '../../src/database/migrator';

/**
 * The API loads compiled `.js` migrations from dist/. Under Jest the sources are `.ts`, so this
 * file system shows each `src/database/migrations/*.ts` file as `.js` and loads the `.ts` source
 * through Jest. The real FolderMigrationProvider then filters, names and sorts them exactly as
 * it does at runtime.
 */
export const sourceMigrationFileSystem: MigrationFileSystem = {
  isDirectory: (path) => nodeFileSystem.isDirectory(path),
  readdir: async (path) =>
    (await nodeFileSystem.readdir(path)).map((fileName) =>
      fileName.endsWith('.d.ts') ? fileName : fileName.replace(/\.ts$/, '.js'),
    ),
  importModule: (path) => Promise.resolve(jest.requireActual<unknown>(path.replace(/\.js$/, '.ts'))),
};

/** Provider over the migration sources in src/database/migrations (MIGRATIONS_FOLDER under Jest). */
export function sourceMigrationProvider(): FolderMigrationProvider {
  return new FolderMigrationProvider(MIGRATIONS_FOLDER, sourceMigrationFileSystem);
}
