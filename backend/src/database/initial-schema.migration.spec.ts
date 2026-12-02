import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DummyDriver, type DatabaseConnection, type Kysely, type QueryResult } from 'kysely';
import { kyselyWith } from '../../test/support/fake-kysely';
import { down, up } from './migrations/202612011200_initial_schema';

const SCHEMA_DOCUMENT = join(__dirname, '..', '..', '..', 'docs', 'architecture', 'database-schema.md');

const TABLES_IN_CREATE_ORDER = [
  'users',
  'user_permissions',
  'menu_items',
  'ingredients',
  'inventory',
  'recipes',
  'recipe_lines',
  'orders',
  'order_items',
  'reservations',
  'order_status_history',
  'stock_movements',
  'audit_logs',
  'idempotency_records',
];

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

async function record(migrate: (db: Kysely<unknown>) => Promise<void>): Promise<string[]> {
  const driver = new RecordingDriver();
  await migrate(kyselyWith(driver) as unknown as Kysely<unknown>);
  return driver.statements;
}

/** Drops `--` comments, collapses whitespace, splits on `;`. */
function normalize(sqlText: string): string[] {
  return sqlText
    .replace(/--[^\n]*/g, '')
    .split(';')
    .map((statement) => statement.replace(/\s+/g, ' ').trim())
    .filter((statement) => statement.length > 0);
}

/** The ```sql block of section 5 "Proposed DDL" in database-schema.md. */
function documentedDdl(): string[] {
  const document = readFileSync(SCHEMA_DOCUMENT, 'utf8').replace(/\r\n/g, '\n');
  const section = document.split('\n## 5. ')[1]?.split('\n## 6. ')[0] ?? '';
  const block = /```sql\n([\s\S]*?)```/.exec(section)?.[1];
  if (block === undefined) {
    throw new Error(`No sql block in section 5 of ${SCHEMA_DOCUMENT}`);
  }
  return normalize(block);
}

describe('202612011200_initial_schema', () => {
  describe('up', () => {
    it('applies the DDL of database-schema.md §5 unchanged and in the same order', async () => {
      const applied = (await record(up)).flatMap(normalize);
      expect(applied).toEqual(documentedDdl());
    });

    it('creates the 14 tables in foreign-key order, then 16 indexes', async () => {
      const statements = await record(up);
      const tables = statements
        .map((statement) => /^CREATE TABLE (\w+)/.exec(statement)?.[1])
        .filter((table) => table !== undefined);

      expect(tables).toEqual(TABLES_IN_CREATE_ORDER);
      expect(statements.slice(14).every((statement) => /^CREATE (UNIQUE )?INDEX /.test(statement))).toBe(true);
      expect(statements).toHaveLength(14 + 16);
    });

    it('declares every foreign key ON DELETE RESTRICT (ADR-008)', async () => {
      const ddl = (await record(up)).join('\n');
      const references = ddl.match(/REFERENCES \w+ \([^)]*\)/g) ?? [];
      const restricted = ddl.match(/REFERENCES \w+ \([^)]*\) ON DELETE RESTRICT/g) ?? [];

      expect(references).toHaveLength(20);
      expect(restricted).toEqual(references.map((reference) => `${reference} ON DELETE RESTRICT`));
    });

    it('makes inventory.available a stored generated column guarded by the stock checks', async () => {
      const inventory = (await record(up)).find((statement) => statement.startsWith('CREATE TABLE inventory'));

      expect(inventory).toContain('available     numeric     GENERATED ALWAYS AS (on_hand - reserved) STORED');
      expect(inventory).toContain('CHECK (reserved >= 0)');
      expect(inventory).toContain('CHECK (on_hand >= reserved)');
    });
  });

  describe('down', () => {
    it('drops every table in reverse foreign-key order, without CASCADE', async () => {
      const statements = await record(down);

      expect(statements).toEqual([...TABLES_IN_CREATE_ORDER].reverse().map((table) => `DROP TABLE ${table}`));
    });
  });
});
