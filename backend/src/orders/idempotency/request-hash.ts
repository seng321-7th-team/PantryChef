import { createHash } from 'node:crypto';
import { compareCodeUnits } from '../../common/sort/compare-code-units';

/**
 * Canonical JSON text of a validated request body (S3-16 plan §4, decision K5):
 *
 * - object keys are sorted (by UTF-16 code unit, as `Array.prototype.sort`), at every level;
 * - arrays keep their order, so reordering the items of an order changes the text;
 * - object properties that are `undefined` (or functions or symbols) are left out, so an optional
 *   field that is absent and one that is `undefined` give the same text;
 * - everything else follows `JSON.stringify`: `toJSON()` is applied, `undefined` inside an array
 *   becomes `null`, and a `bigint` throws.
 *
 * Unknown fields never reach this function: request bodies are validated first and an
 * undeclared field is `422 VALIDATION_FAILED` before the key is looked at.
 */
export function canonicalJson(value: unknown): string {
  const text = serialize(value, false);
  if (text === undefined) {
    throw new TypeError('A request hash needs a JSON value, not undefined, a function or a symbol.');
  }
  return text;
}

/** SHA-256 of `canonicalJson(value)` in UTF-8: the 32-byte `idempotency_records.request_hash`. */
export function requestHash(value: unknown): Buffer {
  return createHash('sha256').update(canonicalJson(value), 'utf8').digest();
}

/** `undefined` means "leave this property out" (only possible when `inArray` is false). */
function serialize(value: unknown, inArray: boolean): string | undefined {
  const json = hasToJson(value) ? value.toJSON() : value;
  if (json === undefined || typeof json === 'function' || typeof json === 'symbol') {
    return inArray ? 'null' : undefined;
  }
  if (json === null || typeof json !== 'object') {
    return JSON.stringify(json);
  }
  if (Array.isArray(json)) {
    return `[${json.map((element) => serialize(element, true)).join(',')}]`;
  }
  const record = json as Record<string, unknown>;
  const members: string[] = [];
  for (const key of Object.keys(record).sort(compareCodeUnits)) {
    const member = serialize(record[key], false);
    if (member !== undefined) {
      members.push(`${JSON.stringify(key)}:${member}`);
    }
  }
  return `{${members.join(',')}}`;
}

function hasToJson(value: unknown): value is { toJSON(): unknown } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { toJSON?: unknown }).toJSON === 'function'
  );
}
