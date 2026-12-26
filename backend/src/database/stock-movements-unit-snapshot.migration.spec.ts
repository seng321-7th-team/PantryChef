import { documentedSqlBlocks, normalizeSql, recordStatements } from '../../test/support/schema-document';
import { down, up } from './migrations/202612161400_stock_movements_unit_snapshot';

const MIGRATION = '202612161400_stock_movements_unit_snapshot';

/** The ```sql block of database-schema.md §5 that starts with `-- <migration name>`. */
function documentedStatements(): string[] {
  const block = documentedSqlBlocks().find((candidate) => candidate.startsWith(`-- ${MIGRATION}`));
  if (block === undefined) {
    throw new Error(`database-schema.md §5 has no sql block for ${MIGRATION}`);
  }
  return normalizeSql(block);
}

describe(MIGRATION, () => {
  it('up applies the statements listed for it in database-schema.md §5, unchanged and in the same order', async () => {
    const applied = (await recordStatements(up)).flatMap(normalizeSql);
    expect(applied).toEqual(documentedStatements());
  });

  it('up fills the existing rows before the column becomes NOT NULL', async () => {
    expect((await recordStatements(up)).flatMap(normalizeSql)).toEqual([
      'ALTER TABLE stock_movements ADD COLUMN unit_snapshot text',
      'UPDATE stock_movements SET unit_snapshot = ingredients.unit FROM ingredients WHERE ingredients.id = stock_movements.ingredient_id',
      'ALTER TABLE stock_movements ALTER COLUMN unit_snapshot SET NOT NULL',
      "ALTER TABLE stock_movements ADD CONSTRAINT ck_stock_movements_unit CHECK (unit_snapshot IN ('g', 'ml', 'piece'))",
    ]);
  });

  it('down drops the CHECK and then the column', async () => {
    expect((await recordStatements(down)).flatMap(normalizeSql)).toEqual([
      'ALTER TABLE stock_movements DROP CONSTRAINT ck_stock_movements_unit',
      'ALTER TABLE stock_movements DROP COLUMN unit_snapshot',
    ]);
  });
});
