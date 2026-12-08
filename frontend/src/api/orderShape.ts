// Shape check for an `Order` in a successful answer (api/openapi.yaml: the same required fields in
// 0.2.1 and in 0.3.0, #158). It checks the required fields, their JSON types and the explicit schema
// limits (minItems, minimum, the status enum) and nothing else: no business rule, so a replayed
// order that is no longer PENDING is still a valid answer. Formats (uuid, date-time) and optional
// fields are not checked.

const ORDER_STATUSES: ReadonlySet<unknown> = new Set(['PENDING', 'PREPARING', 'READY', 'CANCELLED']);

type Fields = Record<string, unknown>;

function isObject(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringProblem(value: unknown, path: string): string | null {
  return typeof value === 'string' ? null : `${path} must be a string`;
}

function integerProblem(value: unknown, path: string, minimum: number): string | null {
  return Number.isInteger(value) && (value as number) >= minimum ? null : `${path} must be an integer of at least ${minimum}`;
}

function numberProblem(value: unknown, path: string, minimum: number): string | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum ? null : `${path} must be a number of at least ${minimum}`;
}

function statusProblem(value: unknown, path: string): string | null {
  return ORDER_STATUSES.has(value) ? null : `${path} must be an order status`;
}

function userSummaryProblem(value: unknown, path: string): string | null {
  if (!isObject(value)) return `${path} must be an object`;
  return stringProblem(value.id, `${path}.id`) ?? stringProblem(value.username, `${path}.username`) ?? stringProblem(value.fullName, `${path}.fullName`);
}

function nonEmptyArrayProblem(value: unknown, path: string, each: (item: unknown, itemPath: string) => string | null): string | null {
  if (!Array.isArray(value) || value.length === 0) return `${path} must be a non-empty array`;
  for (let i = 0; i < value.length; i += 1) {
    const problem = each(value[i], `${path}[${i}]`);
    if (problem) return problem;
  }
  return null;
}

function orderItemProblem(value: unknown, path: string): string | null {
  if (!isObject(value)) return `${path} must be an object`;
  return (
    stringProblem(value.id, `${path}.id`) ??
    stringProblem(value.menuItemId, `${path}.menuItemId`) ??
    stringProblem(value.menuItemName, `${path}.menuItemName`) ??
    integerProblem(value.quantity, `${path}.quantity`, 1) ??
    numberProblem(value.unitPrice, `${path}.unitPrice`, 0) ??
    integerProblem(value.recipeVersion, `${path}.recipeVersion`, 1)
  );
}

function statusChangeProblem(value: unknown, path: string): string | null {
  if (!isObject(value)) return `${path} must be an object`;
  return statusProblem(value.toStatus, `${path}.toStatus`) ?? userSummaryProblem(value.changedBy, `${path}.changedBy`) ?? stringProblem(value.changedAt, `${path}.changedAt`);
}

/** `null` when `value` has the required structure of `Order`, otherwise the first problem found. */
export function orderShapeProblem(value: unknown): string | null {
  if (!isObject(value)) return 'the order must be an object';
  return (
    stringProblem(value.id, 'id') ??
    integerProblem(value.orderNumber, 'orderNumber', 1) ??
    statusProblem(value.status, 'status') ??
    nonEmptyArrayProblem(value.items, 'items', orderItemProblem) ??
    numberProblem(value.totalPrice, 'totalPrice', 0) ??
    userSummaryProblem(value.createdBy, 'createdBy') ??
    stringProblem(value.createdAt, 'createdAt') ??
    stringProblem(value.updatedAt, 'updatedAt') ??
    nonEmptyArrayProblem(value.statusHistory, 'statusHistory', statusChangeProblem)
  );
}
