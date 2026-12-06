import { documentedSqlBlocks, normalizeSql, recordStatements } from '../../test/support/schema-document';
import { down, up } from './migrations/202612011200_initial_schema';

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

/** The first ```sql block of database-schema.md §5: the DDL of this migration. Later migrations follow it. */
function documentedDdl(): string[] {
  return normalizeSql(documentedSqlBlocks()[0]);
}

describe('202612011200_initial_schema', () => {
  describe('up', () => {
    it('applies the first DDL block of database-schema.md §5 unchanged and in the same order', async () => {
      const applied = (await recordStatements(up)).flatMap(normalizeSql);
      expect(applied).toEqual(documentedDdl());
    });

    it('creates the 14 tables in foreign-key order, then 16 indexes', async () => {
      const statements = await recordStatements(up);
      const tables = statements
        .map((statement) => /^CREATE TABLE (\w+)/.exec(statement)?.[1])
        .filter((table) => table !== undefined);

      expect(tables).toEqual(TABLES_IN_CREATE_ORDER);
      expect(statements.slice(14).every((statement) => /^CREATE (UNIQUE )?INDEX /.test(statement))).toBe(true);
      expect(statements).toHaveLength(14 + 16);
    });

    it('declares every foreign key ON DELETE RESTRICT (ADR-008)', async () => {
      const ddl = (await recordStatements(up)).join('\n');
      const references = ddl.match(/REFERENCES \w+ \([^)]*\)/g) ?? [];
      const restricted = ddl.match(/REFERENCES \w+ \([^)]*\) ON DELETE RESTRICT/g) ?? [];

      expect(references).toHaveLength(20);
      expect(restricted).toEqual(references.map((reference) => `${reference} ON DELETE RESTRICT`));
    });

    it('makes inventory.available a stored generated column guarded by the stock checks', async () => {
      const inventory = (await recordStatements(up)).find((statement) => statement.startsWith('CREATE TABLE inventory'));

      expect(inventory).toContain('available     numeric     GENERATED ALWAYS AS (on_hand - reserved) STORED');
      expect(inventory).toContain('CHECK (reserved >= 0)');
      expect(inventory).toContain('CHECK (on_hand >= reserved)');
    });
  });

  describe('down', () => {
    it('drops every table in reverse foreign-key order, without CASCADE', async () => {
      const statements = await recordStatements(down);

      expect(statements).toEqual([...TABLES_IN_CREATE_ORDER].reverse().map((table) => `DROP TABLE ${table}`));
    });
  });
});
