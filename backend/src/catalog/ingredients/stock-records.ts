import type { Transaction } from 'kysely';
import type { Database } from '../../database/database.types';

/**
 * The part of `InventoryService` (inventory module, S3-37B) that the ingredient services need,
 * as agreed in #140. Both methods run in the caller's transaction and never commit or roll back.
 *
 * - `createStockRecord` inserts the ingredient's stock row with `on_hand` and `reserved` at 0.
 * - `isStockInUse` locks the stock row `FOR UPDATE` until the caller commits and returns `true`
 *   when there is stock or reserved stock (`404 RESOURCE_NOT_FOUND` without a stock row). Call it
 *   before `UPDATE ingredients`, so `inventory` is locked first, as in order creation (#140).
 *
 * Catalog doesn't write the `inventory` table itself (ADR-002). The module that provides
 * `IngredientsService` binds this token to `InventoryService`
 * (`{ provide: STOCK_RECORDS, useExisting: InventoryService }`).
 */
export interface StockRecords {
  createStockRecord(tx: Transaction<Database>, ingredientId: string): Promise<void>;
  isStockInUse(tx: Transaction<Database>, ingredientId: string): Promise<boolean>;
}

export const STOCK_RECORDS = Symbol('StockRecords');
