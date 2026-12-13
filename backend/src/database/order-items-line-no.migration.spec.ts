import { documentedSqlBlocks, normalizeSql, recordStatements } from '../../test/support/schema-document';
import { down, up } from './migrations/202612040640_order_items_line_no';

const MIGRATION = '202612040640_order_items_line_no';

/** The ```sql block of database-schema.md §5 that starts with `-- <migration name>`. */
function documentedStatements(): string[] {
  const block = documentedSqlBlocks().find((candidate) => candidate.startsWith(`-- ${MIGRATION}`));
  if (block === undefined) {
    throw new Error(`database-schema.md §5 has no sql block for ${MIGRATION}`);
  }
  return normalizeSql(block);
}

describe(MIGRATION, () => {
  describe('up', () => {
    it('applies the statements listed for it in database-schema.md §5, unchanged and in the same order', async () => {
      const applied = (await recordStatements(up)).flatMap(normalizeSql);
      expect(applied).toEqual(documentedStatements());
    });

    it('adds a nullable column, numbers the existing rows by id within each order, then makes it NOT NULL and adds the constraints', async () => {
      expect((await recordStatements(up)).flatMap(normalizeSql)).toEqual([
        'ALTER TABLE order_items ADD COLUMN line_no smallint',
        'UPDATE order_items SET line_no = numbered.line_no FROM (SELECT id, row_number() OVER (PARTITION BY order_id ORDER BY id) AS line_no FROM order_items) AS numbered WHERE order_items.id = numbered.id',
        'ALTER TABLE order_items ALTER COLUMN line_no SET NOT NULL',
        'ALTER TABLE order_items ADD CONSTRAINT uq_order_items_order_id_line_no UNIQUE (order_id, line_no)',
        'ALTER TABLE order_items ADD CONSTRAINT ck_order_items_line_no CHECK (line_no >= 1)',
      ]);
    });
  });

  describe('down', () => {
    it('drops the CHECK, then the UNIQUE constraint, then the column', async () => {
      expect((await recordStatements(down)).flatMap(normalizeSql)).toEqual([
        'ALTER TABLE order_items DROP CONSTRAINT ck_order_items_line_no',
        'ALTER TABLE order_items DROP CONSTRAINT uq_order_items_order_id_line_no',
        'ALTER TABLE order_items DROP COLUMN line_no',
      ]);
    });

    it('drops exactly the constraints that up adds, in reverse order', async () => {
      const added = (await recordStatements(up))
        .map((statement) => /ADD CONSTRAINT (\w+)/.exec(statement)?.[1])
        .filter((name) => name !== undefined);
      const dropped = (await recordStatements(down))
        .map((statement) => /DROP CONSTRAINT (\w+)/.exec(statement)?.[1])
        .filter((name) => name !== undefined);

      expect(added).toEqual(['uq_order_items_order_id_line_no', 'ck_order_items_line_no']);
      expect(dropped).toEqual([...added].reverse());
    });
  });
});
