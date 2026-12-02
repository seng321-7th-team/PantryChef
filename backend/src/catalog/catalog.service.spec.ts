import type { Transaction } from 'kysely';
import { recordingKysely } from '../../test/support/recording-kysely';
import { ProblemException } from '../common/problem/problem-details';
import type { Database } from '../database/database.types';
import { CatalogService } from './catalog.service';

// Simulated database: these tests check the SQL and the answer shape. The lock itself is checked
// on PostgreSQL in test/integration/menu-items.integration.spec.ts.

const A = '1a2b3c4d-0000-4000-8000-00000000000a';
const B = '2b3c4d5e-0000-4000-8000-00000000000b';

function service(rows: unknown[]) {
  const { db, queries } = recordingKysely(rows);
  return { tx: db as unknown as Transaction<Database>, queries, catalog: new CatalogService() };
}

describe('CatalogService.lockMenuItemsForOrder', () => {
  it('locks the menu items FOR SHARE in ascending id order, each id once, and returns them by id', async () => {
    const { tx, queries, catalog } = service([
      { id: A, name: 'Margherita', price: '180.50', active: true },
      { id: B, name: 'Bianca', price: '200.00', active: false },
    ]);

    const locked = await catalog.lockMenuItemsForOrder(tx, [B.toUpperCase(), A, B]);

    expect(queries).toHaveLength(1);
    expect(queries[0].sql).toBe('select "id", "name", "price", "active" from "menu_items" where "id" in ($1, $2) order by "id" for share');
    expect(queries[0].parameters).toEqual([A, B]);
    expect(locked).toEqual(
      new Map([
        [A, { active: true, name: 'Margherita', price: '180.50' }],
        [B, { active: false, name: 'Bianca', price: '200.00' }],
      ]),
    );
  });

  it('answers 404 RESOURCE_NOT_FOUND naming the unknown ids', async () => {
    const { tx, catalog } = service([{ id: A, name: 'Margherita', price: '180.50', active: true }]);

    const error = await catalog.lockMenuItemsForOrder(tx, [A, B]).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ProblemException);
    expect((error as ProblemException).toProblem()).toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
    expect((error as ProblemException).toProblem().detail).toContain(B);
  });

  it('locks nothing for an empty list', async () => {
    const { tx, queries, catalog } = service([]);
    await expect(catalog.lockMenuItemsForOrder(tx, [])).resolves.toEqual(new Map());
    expect(queries).toHaveLength(0);
  });
});
