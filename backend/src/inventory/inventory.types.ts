import type { Page } from '../common/pagination/page';
import type { StockAdjustmentReason, StockMovementType, Unit } from '../database/database.types';
import type { UserSummary } from '../users/users.service';

/** Input of `InventoryService.adjustStock()`; `StockAdjustmentInputDto` after validation. */
export interface StockAdjustmentInput {
  ingredientId: string;
  /** Positive adds stock, negative removes it. Never 0; positive for `INITIAL_STOCK`. */
  quantityDelta: number;
  reason: StockAdjustmentReason;
  note?: string;
}

/** A locked `inventory` row (`lockStockRows`). Values are exact `numeric` strings. */
export interface StockRow {
  ingredientId: string;
  onHand: string;
  reserved: string;
  available: string;
}

/** `InventoryItem` in api/openapi.yaml. */
export interface InventoryItem {
  ingredientId: string;
  ingredientName: string;
  ingredientActive: boolean;
  unit: Unit;
  onHand: number;
  reserved: number;
  available: number;
  lowStockThreshold: number;
  lowStock: boolean;
  updatedAt: string;
}

/** `InventoryItemPage` in api/openapi.yaml. */
export type InventoryItemPage = Page<InventoryItem>;

/** `StockMovement` in api/openapi.yaml. */
export interface StockMovement {
  id: string;
  ingredientId: string;
  /** Current name of the ingredient, also after a rename or a deactivation. */
  ingredientName: string;
  /** Unit of the quantities at the time of the movement. */
  unit: Unit;
  type: StockMovementType;
  quantity: number;
  onHandAfter: number;
  reservedAfter: number;
  orderId?: string;
  reservationId?: string;
  reason?: StockAdjustmentReason;
  note?: string;
  performedBy: UserSummary;
  createdAt: string;
}

/** `StockMovementPage` in api/openapi.yaml. */
export type StockMovementPage = Page<StockMovement>;

/** `LowStockAlertList` in api/openapi.yaml: every current alert, not paged. */
export interface LowStockAlertList {
  items: InventoryItem[];
  generatedAt: string;
}
