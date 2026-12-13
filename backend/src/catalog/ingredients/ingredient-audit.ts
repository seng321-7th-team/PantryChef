import type { Transaction } from 'kysely';
import type { Database } from '../../database/database.types';

/** The ingredient entries of `AuditEntry` (audit module, S3-38, #120). */
export interface IngredientAuditEntry {
  action: 'INGREDIENT_DEACTIVATED' | 'INGREDIENT_REACTIVATED';
  entityType: 'INGREDIENT';
  entityId: string;
  actorId: string;
}

/**
 * The part of `AuditService` that the ingredient services need: `record` writes the entry in the
 * caller's transaction, so it is saved together with the change or not at all (#120).
 *
 * The module that provides `IngredientsService` binds this token to `AuditService`
 * (`{ provide: INGREDIENT_AUDIT, useExisting: AuditService }`).
 */
export interface IngredientAudit {
  record(tx: Transaction<Database>, entry: IngredientAuditEntry): Promise<unknown>;
}

export const INGREDIENT_AUDIT = Symbol('IngredientAudit');
