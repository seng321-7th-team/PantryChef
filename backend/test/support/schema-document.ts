import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DummyDriver, type DatabaseConnection, type Kysely, type QueryResult } from 'kysely';
import { kyselyWith } from './fake-kysely';

export const SCHEMA_DOCUMENT = join(__dirname, '..', '..', '..', 'docs', 'architecture', 'database-schema.md');

/** Records the SQL of every query instead of sending it anywhere. */
class RecordingDriver extends DummyDriver {
  readonly statements: string[] = [];

  override acquireConnection(): Promise<DatabaseConnection> {
    const statements = this.statements;
    return Promise.resolve({
      executeQuery<R>(query: { sql: string }): Promise<QueryResult<R>> {
        statements.push(query.sql);
        return Promise.resolve({ rows: [] });
      },
      streamQuery(): never {
        throw new Error('streamQuery is not used by migrations');
      },
    });
  }
}

/** The SQL statements that a migration's up() or down() sends, in order. */
export async function recordStatements(migrate: (db: Kysely<unknown>) => Promise<void>): Promise<string[]> {
  const driver = new RecordingDriver();
  await migrate(kyselyWith(driver) as unknown as Kysely<unknown>);
  return driver.statements;
}

/** Drops `--` comments, collapses whitespace, splits on `;`. */
export function normalizeSql(sqlText: string): string[] {
  return sqlText
    .replace(/--[^\n]*/g, '')
    .split(';')
    .map((statement) => statement.replace(/\s+/g, ' ').trim())
    .filter((statement) => statement.length > 0);
}

/**
 * The ```sql blocks of section 5 "DDL (migrations)" in database-schema.md, in document order: the DDL
 * of the initial migration first, then one block for each later migration.
 */
export function documentedSqlBlocks(): string[] {
  const document = readFileSync(SCHEMA_DOCUMENT, 'utf8').replace(/\r\n/g, '\n');
  const section = document.split('\n## 5. ')[1]?.split('\n## 6. ')[0] ?? '';
  const blocks = [...section.matchAll(/```sql\n([\s\S]*?)```/g)].map((match) => match[1]);
  if (blocks.length === 0) {
    throw new Error(`No sql block in section 5 of ${SCHEMA_DOCUMENT}`);
  }
  return blocks;
}
