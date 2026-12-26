import { documentedSqlBlocks, normalizeSql, recordStatements } from '../../test/support/schema-document';
import { AUDIT_ACTIONS } from '../audit/audit-query.dto';
import { down, up } from './migrations/202612161300_audit_logs_user_status_changed';

const MIGRATION = '202612161300_audit_logs_user_status_changed';

/** The ```sql block of database-schema.md §5 that starts with `-- <migration name>`. */
function documentedStatements(): string[] {
  const block = documentedSqlBlocks().find((candidate) => candidate.startsWith(`-- ${MIGRATION}`));
  if (block === undefined) {
    throw new Error(`database-schema.md §5 has no sql block for ${MIGRATION}`);
  }
  return normalizeSql(block);
}

/** The quoted values of the `CHECK (action IN (...))` list in a statement. */
function checkedActions(statement: string): string[] {
  const list = /CHECK \(action IN \(([^)]*)\)\)/.exec(statement)?.[1] ?? '';
  return [...list.matchAll(/'([A-Z_]+)'/g)].map((match) => match[1]);
}

describe(MIGRATION, () => {
  describe('up', () => {
    it('applies the statements listed for it in database-schema.md §5, unchanged and in the same order', async () => {
      const applied = (await recordStatements(up)).flatMap(normalizeSql);
      expect(applied).toEqual(documentedStatements());
    });

    it('drops ck_audit_logs_action and adds it again under the same name', async () => {
      const applied = (await recordStatements(up)).flatMap(normalizeSql);

      expect(applied).toHaveLength(2);
      expect(applied[0]).toBe('ALTER TABLE audit_logs DROP CONSTRAINT ck_audit_logs_action');
      expect(applied[1]).toMatch(/^ALTER TABLE audit_logs ADD CONSTRAINT ck_audit_logs_action CHECK \(action IN \(/);
    });

    it('allows exactly the AuditAction values of the contract, in the same order', async () => {
      const [, added] = (await recordStatements(up)).flatMap(normalizeSql);
      expect(checkedActions(added)).toEqual([...AUDIT_ACTIONS]);
      expect(checkedActions(added)).toContain('USER_STATUS_CHANGED');
    });
  });

  describe('down', () => {
    it('restores the list of the initial schema: the same actions without USER_STATUS_CHANGED', async () => {
      const [dropped, added] = (await recordStatements(down)).flatMap(normalizeSql);

      expect(dropped).toBe('ALTER TABLE audit_logs DROP CONSTRAINT ck_audit_logs_action');
      expect(checkedActions(added)).toEqual(AUDIT_ACTIONS.filter((action) => action !== 'USER_STATUS_CHANGED'));
    });

    it('adds back the list that the initial migration documents', async () => {
      const [initial] = documentedSqlBlocks();
      const initialCheck = normalizeSql(initial).find((statement) => statement.startsWith('CREATE TABLE audit_logs'));
      const [, added] = (await recordStatements(down)).flatMap(normalizeSql);

      expect(checkedActions(added)).toEqual(checkedActions(initialCheck ?? ''));
    });
  });
});
