import type { Transaction } from 'kysely';
import type { Database } from '../../database/database.types';

/**
 * The part of `InventoryService` (inventory module, S3-37B) that ingredient creation needs, as
 * agreed in #140. `createStockRecord` inserts the ingredient's stock row with `on_hand` and
 * `reserved` at 0 in the caller's transaction, and never commits or rolls back.
 *
 * Catalog doesn't write the `inventory` table itself (ADR-002). The module that provides
 * `IngredientsService` binds this token to `InventoryService`
 * (`{ provide: STOCK_RECORDS, useExisting: InventoryService }`).
 */
export interface StockRecords {
  createStockRecord(tx: Transaction<Database>, ingredientId: string): Promise<void>;
}

export const STOCK_RECORDS = Symbol('StockRecords');
