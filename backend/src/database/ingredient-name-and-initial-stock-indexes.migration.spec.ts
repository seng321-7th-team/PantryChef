import { documentedSqlBlocks, normalizeSql, recordStatements } from '../../test/support/schema-document';
import { up as initialUp } from './migrations/202612011200_initial_schema';
import { down, up } from './migrations/202612031730_ingredient_name_and_initial_stock_indexes';

const MIGRATION = '202612031730_ingredient_name_and_initial_stock_indexes';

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

    it('replaces the exact-match name constraint with a unique index on lower(name), then adds the INITIAL_STOCK index', async () => {
      expect((await recordStatements(up)).flatMap(normalizeSql)).toEqual([
        'ALTER TABLE ingredients DROP CONSTRAINT uq_ingredients_name',
        'CREATE UNIQUE INDEX uq_ingredients_name_lower ON ingredients (lower(name))',
        "CREATE UNIQUE INDEX uq_stock_movements_one_initial_stock ON stock_movements (ingredient_id) WHERE reason = 'INITIAL_STOCK'",
      ]);
    });
  });

  describe('down', () => {
    it('drops both indexes, then adds back the constraint of the initial schema', async () => {
      expect((await recordStatements(down)).flatMap(normalizeSql)).toEqual([
        'DROP INDEX uq_stock_movements_one_initial_stock',
        'DROP INDEX uq_ingredients_name_lower',
        'ALTER TABLE ingredients ADD CONSTRAINT uq_ingredients_name UNIQUE (name)',
      ]);
    });

    it('restores the same definition that 202612011200_initial_schema created', async () => {
      const ingredients = (await recordStatements(initialUp)).find((statement) =>
        statement.startsWith('CREATE TABLE ingredients'),
      );
      const restored = (await recordStatements(down)).at(-1);

      expect(ingredients).toContain('CONSTRAINT uq_ingredients_name UNIQUE (name),');
      expect(restored).toBe('ALTER TABLE ingredients ADD CONSTRAINT uq_ingredients_name UNIQUE (name)');
    });
  });
});
