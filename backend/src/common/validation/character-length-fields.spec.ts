// The DTOs below are imported before anything that loads @nestjs/common, so load the metadata API here.
import 'reflect-metadata';
import type { Type } from '@nestjs/common';
import { CreateIngredientDto } from '../../catalog/ingredients/create-ingredient.dto';
import { ListInventoryQueryDto } from '../../inventory/inventory-query.dto';
import { StockAdjustmentInputDto } from '../../inventory/stock-adjustment-input.dto';
import { CreateOrderDto } from '../../orders/dto/create-order.dto';
import { OrderStatusUpdateDto } from '../../orders/dto/order-status-update.dto';
import { ProblemException, type FieldError } from '../problem/problem-details';
import { createValidationPipe } from './validation';

// Locks the character length checks of every field that counts code points, through the DTOs and the
// global validation pipe: what counts as a character, the limits, the messages and the field paths.

const ID = '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a51';
const PIZZA = '\u{1F355}'; // one code point, two UTF-16 code units
const E_ACUTE = 'é'; // two code points, one user-perceived character, not normalized
const HEART = '❤️'; // a character and a variation selector: two code points

const isLengthError = (error: FieldError): boolean => error.message.endsWith(' characters');

/** The field errors of `value`, or [] when it is valid. */
async function errorsOf(metatype: Type, type: 'body' | 'query', value: object): Promise<FieldError[]> {
  try {
    await createValidationPipe().transform(value, { type, metatype });
    return [];
  } catch (error) {
    if (!(error instanceof ProblemException)) {
      throw error;
    }
    return error.problemOptions.errors ?? [];
  }
}

interface FieldCase {
  name: string;
  metatype: Type;
  type: 'body' | 'query';
  build: (value: unknown) => object;
  field: string;
  property: string;
  max: number;
  min?: number;
}

const FIELDS: FieldCase[] = [
  {
    name: 'StockAdjustmentInput.note',
    metatype: StockAdjustmentInputDto,
    type: 'body',
    build: (note) => ({ ingredientId: ID, quantityDelta: 1, reason: 'OTHER', note }),
    field: 'note',
    property: 'note',
    max: 500,
  },
  {
    name: 'GET /inventory search',
    metatype: ListInventoryQueryDto,
    type: 'query',
    build: (search) => ({ search }),
    field: 'search',
    property: 'search',
    max: 100,
  },
  {
    name: 'OrderCreate.tableLabel',
    metatype: CreateOrderDto,
    type: 'body',
    build: (tableLabel) => ({ tableLabel, items: [{ menuItemId: ID, quantity: 1 }] }),
    field: 'tableLabel',
    property: 'tableLabel',
    max: 20,
  },
  {
    name: 'OrderCreate.note',
    metatype: CreateOrderDto,
    type: 'body',
    build: (note) => ({ note, items: [{ menuItemId: ID, quantity: 1 }] }),
    field: 'note',
    property: 'note',
    max: 500,
  },
  {
    name: 'OrderItemInput.note',
    metatype: CreateOrderDto,
    type: 'body',
    build: (note) => ({ items: [{ menuItemId: ID, quantity: 1, note }] }),
    field: 'items[0].note',
    property: 'note',
    max: 200,
  },
  {
    name: 'OrderStatusUpdate.reason',
    metatype: OrderStatusUpdateDto,
    type: 'body',
    build: (reason) => ({ status: 'CANCELLED', reason }),
    field: 'reason',
    property: 'reason',
    min: 3,
    max: 500,
  },
];

describe.each(FIELDS)('$name', ({ metatype, type, build, field, property, max, min }) => {
  const errorsFor = (value: unknown) => errorsOf(metatype, type, build(value));
  const tooLong = [{ field, message: `${property} must be at most ${max} characters` }];

  it(`accepts ${max} characters, a surrogate pair counting as one`, async () => {
    await expect(errorsFor(PIZZA.repeat(max))).resolves.toEqual([]);
    await expect(errorsFor('a'.repeat(max))).resolves.toEqual([]);
  });

  it(`rejects ${max + 1} characters with "${property} must be at most ${max} characters"`, async () => {
    await expect(errorsFor(PIZZA.repeat(max + 1))).resolves.toEqual(tooLong);
    await expect(errorsFor('a'.repeat(max + 1))).resolves.toEqual(tooLong);
  });

  it('counts a combining mark and a variation selector as characters of their own', async () => {
    await expect(errorsFor(E_ACUTE.repeat(max / 2))).resolves.toEqual([]);
    await expect(errorsFor(`${E_ACUTE.repeat(max / 2)}e`)).resolves.toEqual(tooLong);
    await expect(errorsFor(HEART.repeat(max / 2))).resolves.toEqual([]);
    await expect(errorsFor(`${HEART.repeat(max / 2)}a`)).resolves.toEqual(tooLong);
  });

  it('adds no length error to a value that is not a string', async () => {
    const errors = await errorsFor(42);

    expect(errors).toContainEqual({ field, message: `${property} must be a string` });
    expect(errors.filter(isLengthError)).toEqual([]);
  });

  if (min !== undefined) {
    const tooShort = [{ field, message: `${property} must be at least ${min} characters` }];

    it(`rejects fewer than ${min} characters with "${property} must be at least ${min} characters"`, async () => {
      await expect(errorsFor(PIZZA.repeat(min - 1))).resolves.toEqual(tooShort);
      await expect(errorsFor(PIZZA.repeat(min))).resolves.toEqual([]);
      await expect(errorsFor(E_ACUTE)).resolves.toEqual(tooShort);
      await expect(errorsFor(`${E_ACUTE}e`)).resolves.toEqual([]);
      await expect(errorsFor('')).resolves.toEqual(tooShort);
    });
  }
});

describe('CharacterLength (IngredientCreate.name)', () => {
  const errorsFor = (name: unknown) => errorsOf(CreateIngredientDto, 'body', { name, unit: 'g', lowStockThreshold: 0 });
  const outOfRange = [{ field: 'name', message: 'name must be between 1 and 100 characters' }];

  it('counts code points between the limits', async () => {
    await expect(errorsFor(PIZZA.repeat(100))).resolves.toEqual([]);
    await expect(errorsFor(PIZZA.repeat(101))).resolves.toEqual(outOfRange);
    await expect(errorsFor(`${E_ACUTE.repeat(50)}e`)).resolves.toEqual(outOfRange);
  });

  it('also fails a value that is not a string', async () => {
    const errors = await errorsFor(42);

    expect(errors).toContainEqual({ field: 'name', message: 'name must be a string' });
    expect(errors.filter(isLengthError)).toEqual(outOfRange);
  });
});
