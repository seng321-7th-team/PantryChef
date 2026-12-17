import type { ActiveOrderStatus, JsonObject, StockAdjustmentReason } from '../database/database.types';

/** Fields every audit entry has. `occurred_at` is not passed in: the database sets it to the transaction time. */
interface AuditEntryBase {
  /** The user who did the action (`audit_logs.actor_id`). */
  actorId: string;
  /** Id of the order, ingredient, menu item or user, depending on `entityType`. */
  entityId: string;
  /** Action-specific data, for example the adjustment delta. Stored as a jsonb object. */
  details?: JsonObject;
}

/**
 * One entry for `AuditService.record()`. The union is keyed on `action`, so a wrong
 * combination (for example a late cancellation without a reason) does not compile (#120).
 */
export type AuditEntry =
  | (AuditEntryBase & {
      action: 'ORDER_CANCELLED';
      entityType: 'ORDER';
      previousStatus: 'PENDING';
      reason?: string;
    })
  | (AuditEntryBase & {
      action: 'ORDER_LATE_CANCELLED';
      entityType: 'ORDER';
      previousStatus: Exclude<ActiveOrderStatus, 'PENDING'>;
      reason: string;
    })
  | (AuditEntryBase & {
      action: 'STOCK_ADJUSTED';
      entityType: 'INGREDIENT';
      reason: StockAdjustmentReason;
    })
  | (AuditEntryBase & {
      action: 'RECIPE_UPDATED';
      entityType: 'MENU_ITEM';
    })
  | (AuditEntryBase & {
      action: 'INGREDIENT_DEACTIVATED' | 'INGREDIENT_REACTIVATED';
      entityType: 'INGREDIENT';
    })
  | (AuditEntryBase & {
      // PUT /users/{userId} (contract 0.5.0, S4-16): `USER_STATUS_CHANGED` for a change of `active`,
      // `USER_PERMISSIONS_CHANGED` for a change of `permissions`; `details` has the old and new values.
      action: 'USER_STATUS_CHANGED' | 'USER_PERMISSIONS_CHANGED';
      entityType: 'USER';
    });
