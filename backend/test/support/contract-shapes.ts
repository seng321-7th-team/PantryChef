/**
 * Small structural checks of response bodies against schemas of api/openapi.yaml 0.4.0 (`Order`,
 * `Problem` and what they contain) and 0.5.0 (`User`, `UserPage`), for tests that call the API over HTTP. Each check lists the
 * schema's required and optional properties and their types and formats; a property the schema
 * does not declare is reported too. No JSON Schema library is used (no new dependency). The
 * `code` of a `Problem` must be one of `ErrorCode` as api/openapi.yaml lists them.
 */

import { contractErrorCodes } from './contract-operations';

type Check = (value: unknown, path: string, errors: string[]) => void;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** RFC 3339 date-time. */
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const string: Check = (value, path, errors) => {
  if (typeof value !== 'string') {
    errors.push(`${path} is not a string`);
  }
};

function matching(pattern: RegExp, format: string): Check {
  return (value, path, errors) => {
    if (typeof value !== 'string' || !pattern.test(value)) {
      errors.push(`${path} is not a ${format}`);
    }
  };
}

const boolean: Check = (value, path, errors) => {
  if (typeof value !== 'boolean') {
    errors.push(`${path} is not a boolean`);
  }
};

const uuid = matching(UUID, 'uuid');
const dateTime = matching(DATE_TIME, 'date-time');

function integer(minimum?: number, maximum?: number): Check {
  return (value, path, errors) => {
    if (!Number.isInteger(value) || (minimum !== undefined && (value as number) < minimum) || (maximum !== undefined && (value as number) > maximum)) {
      errors.push(`${path} is not an integer in [${minimum ?? '-∞'}, ${maximum ?? '∞'}]`);
    }
  };
}

function number(minimum?: number): Check {
  return (value, path, errors) => {
    if (typeof value !== 'number' || !Number.isFinite(value) || (minimum !== undefined && value < minimum)) {
      errors.push(`${path} is not a number ≥ ${minimum ?? '-∞'}`);
    }
  };
}

function oneOf(values: readonly string[]): Check {
  return (value, path, errors) => {
    if (typeof value !== 'string' || !values.includes(value)) {
      errors.push(`${path} is not one of ${values.join(', ')}`);
    }
  };
}

function arrayOf(items: Check): Check {
  return (value, path, errors) => {
    if (!Array.isArray(value)) {
      errors.push(`${path} is not an array`);
      return;
    }
    value.forEach((item, index) => items(item, `${path}[${index}]`, errors));
  };
}

function object(required: Record<string, Check>, optional: Record<string, Check> = {}): Check {
  return (value, path, errors) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      errors.push(`${path} is not an object`);
      return;
    }
    const record = value as Record<string, unknown>;
    for (const [name, check] of Object.entries(required)) {
      if (record[name] === undefined) {
        errors.push(`${path}.${name} is missing`);
      } else {
        check(record[name], `${path}.${name}`, errors);
      }
    }
    for (const [name, check] of Object.entries(optional)) {
      if (record[name] !== undefined) {
        check(record[name], `${path}.${name}`, errors);
      }
    }
    for (const name of Object.keys(record)) {
      if (!(name in required) && !(name in optional)) {
        errors.push(`${path}.${name} is not in the schema`);
      }
    }
  };
}

const ORDER_STATUSES = ['PENDING', 'PREPARING', 'READY', 'CANCELLED'];
const UNITS = ['g', 'ml', 'piece'];

const userSummary = object({ id: uuid, username: string, fullName: string });

/** `User` (contract 0.5.0). `permissions` must also be unique; see userSchemaViolations. */
const user = object({
  id: uuid,
  username: string,
  fullName: string,
  role: oneOf(['WAITER', 'CHEF', 'MANAGER']),
  permissions: arrayOf(oneOf(['ORDER_LATE_CANCEL'])),
  active: boolean,
  createdAt: dateTime,
});

const pageMeta = object({ number: integer(1), size: integer(1), totalItems: integer(0), totalPages: integer(0) });

const userPage = object({ items: arrayOf(user), page: pageMeta });

const orderItem = object(
  {
    id: uuid,
    menuItemId: uuid,
    menuItemName: string,
    quantity: integer(1),
    unitPrice: number(0),
    recipeVersion: integer(1),
  },
  { note: string },
);

const statusChange = object(
  { toStatus: oneOf(ORDER_STATUSES), changedBy: userSummary, changedAt: dateTime },
  { fromStatus: oneOf(ORDER_STATUSES), reason: string },
);

const cancellation = object(
  { previousStatus: oneOf(ORDER_STATUSES), late: boolean, cancelledBy: userSummary, cancelledAt: dateTime },
  { reason: string },
);

const order = object(
  {
    id: uuid,
    orderNumber: integer(),
    status: oneOf(ORDER_STATUSES),
    items: arrayOf(orderItem),
    totalPrice: number(0),
    createdBy: userSummary,
    createdAt: dateTime,
    updatedAt: dateTime,
    statusHistory: arrayOf(statusChange),
  },
  { tableLabel: string, note: string, preparationStartedAt: dateTime, readyAt: dateTime, cancellation },
);

const stockShortage = object({ ingredientId: uuid, ingredientName: string, unit: oneOf(UNITS), required: number(), available: number() });

const problem = object(
  { type: string, title: string, status: integer(400, 599), code: oneOf(contractErrorCodes()) },
  {
    detail: string,
    instance: string,
    traceId: string,
    errors: arrayOf(object({ field: string, message: string })),
    shortages: arrayOf(stockShortage),
  },
);

const nonZeroNumber: Check = (value, path, errors) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value === 0) {
    errors.push(`${path} is not a non-zero number`);
  }
};

const positiveNumber: Check = (value, path, errors) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    errors.push(`${path} is not a number > 0`);
  }
};

function nonEmptyArrayOf(items: Check): Check {
  return (value, path, errors) => {
    if (Array.isArray(value) && value.length === 0) {
      errors.push(`${path} is empty`);
    }
    arrayOf(items)(value, path, errors);
  };
}

const unit = oneOf(UNITS);

/** `StockMovement` (contract 0.5.0, with `ingredientName` and `unit` from S4-15/S4-31). */
const stockMovement = object(
  {
    id: uuid,
    ingredientId: uuid,
    ingredientName: string,
    unit,
    type: oneOf(['RESERVE', 'RELEASE', 'CONSUME', 'ADJUSTMENT']),
    quantity: nonZeroNumber,
    onHandAfter: number(0),
    reservedAfter: number(0),
    performedBy: userSummary,
    createdAt: dateTime,
  },
  {
    orderId: uuid,
    reservationId: uuid,
    reason: oneOf(['INITIAL_STOCK', 'PURCHASE_RECEIVED', 'PHYSICAL_COUNT_CORRECTION', 'WASTE', 'LATE_CANCELLATION_CORRECTION', 'OTHER']),
    note: string,
  },
);

const inventoryItem = object({
  ingredientId: uuid,
  ingredientName: string,
  ingredientActive: boolean,
  unit,
  onHand: number(0),
  reserved: number(0),
  available: number(0),
  lowStockThreshold: number(0),
  lowStock: boolean,
  updatedAt: dateTime,
});

const recipe = object(
  {
    menuItemId: uuid,
    menuItemName: string,
    version: integer(1),
    current: boolean,
    lines: nonEmptyArrayOf(object({ ingredientId: uuid, ingredientName: string, unit, quantity: positiveNumber })),
    updatedAt: dateTime,
  },
  { updatedBy: userSummary },
);

const pageOf = (items: Check): Check => object({ items: arrayOf(items), page: pageMeta });

function violations(check: Check, value: unknown): string[] {
  const errors: string[] = [];
  check(value, '$', errors);
  return errors;
}

/** Ways in which `body` breaks the `Order` schema; empty when it conforms. */
export function orderSchemaViolations(body: unknown): string[] {
  return violations(order, body);
}

/** Ways in which `body` breaks the `User` schema of contract 0.5.0, `uniqueItems` of `permissions` included; empty when it conforms. */
export function userSchemaViolations(body: unknown): string[] {
  const errors = violations(user, body);
  const permissions = (body as { permissions?: unknown } | null)?.permissions;
  if (Array.isArray(permissions) && new Set(permissions).size !== permissions.length) {
    errors.push('$.permissions has duplicate items');
  }
  return errors;
}

/** Ways in which `body` breaks the `UserPage` schema of contract 0.5.0; empty when it conforms. */
export function userPageSchemaViolations(body: unknown): string[] {
  return violations(userPage, body);
}

/** Ways in which `body` breaks the `Problem` schema (with `StockShortage` and `FieldError`); empty when it conforms. */
export function problemSchemaViolations(body: unknown): string[] {
  return violations(problem, body);
}

/** Ways in which `body` breaks the `StockMovement` schema of contract 0.5.0; empty when it conforms. */
export function stockMovementSchemaViolations(body: unknown): string[] {
  return violations(stockMovement, body);
}

/** Ways in which `body` breaks the `StockMovementPage` schema of contract 0.5.0; empty when it conforms. */
export function stockMovementPageSchemaViolations(body: unknown): string[] {
  return violations(pageOf(stockMovement), body);
}

/** Ways in which `body` breaks the `InventoryItemPage` schema; empty when it conforms. */
export function inventoryItemPageSchemaViolations(body: unknown): string[] {
  return violations(pageOf(inventoryItem), body);
}

/** Ways in which `body` breaks the `Recipe` schema; empty when it conforms. */
export function recipeSchemaViolations(body: unknown): string[] {
  return violations(recipe, body);
}

/** Ways in which `body` breaks the `RecipePage` schema; empty when it conforms. */
export function recipePageSchemaViolations(body: unknown): string[] {
  return violations(pageOf(recipe), body);
}
