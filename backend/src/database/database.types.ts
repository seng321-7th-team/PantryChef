/**
 * Kysely table types: one property per table, keyed by the table name.
 *
 * Empty on purpose. S3-15 (#143) adds the schema from
 * docs/architecture/database-schema.md §5 as the first migration and the
 * matching table interfaces here, for example:
 *
 *   inventory: InventoryTable;   // interface InventoryTable { ingredient_id: string; ... }
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Database {}
