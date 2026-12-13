/** `OrderCreate.tableLabel`: at most 20 characters (api/openapi.yaml, #156). */
export const TABLE_LABEL_MAX_LENGTH = 20;

/**
 * Length in characters as the contract counts them (Unicode code points), so a character outside
 * the Basic Multilingual Plane counts once, not twice as in `string.length`.
 */
export function characterLength(value: string): number {
  return [...value].length;
}
