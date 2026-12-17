/**
 * Orders two strings by UTF-16 code unit: the same order as `Array.prototype.sort()` without a
 * comparator, written out so the intent is explicit (`[...ids].sort(compareCodeUnits)`).
 *
 * Do not replace it with `localeCompare`: locale-aware collation orders `_`, digits and upper and
 * lower case differently, which would change the canonical JSON behind the idempotency request hash
 * (a replay of a stored key would no longer match) and the order of permission lists.
 */
export function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
