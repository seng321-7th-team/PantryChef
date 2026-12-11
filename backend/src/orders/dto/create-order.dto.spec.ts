import { ProblemException, type ProblemDetails } from '../../common/problem/problem-details';
import { createValidationPipe } from '../../common/validation/validation';
import { CreateOrderDto, OrderItemInputDto } from './create-order.dto';

const PIZZA = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01';
const SALAD = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c02';

function validate(body: unknown): Promise<unknown> {
  return createValidationPipe().transform(body, { type: 'body', metatype: CreateOrderDto });
}

/** The fields that failed validation, each once, after checking the 422 problem. */
async function failedFields(body: unknown): Promise<string[]> {
  let problem: ProblemDetails;
  try {
    await validate(body);
    return [];
  } catch (error) {
    if (!(error instanceof ProblemException)) {
      throw error;
    }
    problem = error.toProblem();
  }
  expect(problem).toMatchObject({ status: 422, code: 'VALIDATION_FAILED' });
  return [...new Set(problem.errors?.map((error) => error.field))];
}

function items(count: number): Array<{ menuItemId: string; quantity: number }> {
  return Array.from({ length: count }, () => ({ menuItemId: PIZZA, quantity: 1 }));
}

describe('CreateOrderDto (OrderCreate, contract 0.4.0)', () => {
  it('accepts the contract example and keeps the item order', async () => {
    const example = {
      tableLabel: 'T12',
      items: [
        { menuItemId: PIZZA, quantity: 2, note: 'Extra crispy' },
        { menuItemId: SALAD, quantity: 1 },
      ],
    };

    const dto = await validate(example);

    expect(dto).toBeInstanceOf(CreateOrderDto);
    expect(dto).toEqual(example);
    expect((dto as CreateOrderDto).items[0]).toBeInstanceOf(OrderItemInputDto);
  });

  it('accepts the limits: 1 and 50 items, quantity 1 and 50, labels and notes at their maximum length', async () => {
    await expect(failedFields({ items: items(1) })).resolves.toEqual([]);
    await expect(failedFields({ items: items(50) })).resolves.toEqual([]);
    await expect(
      failedFields({
        tableLabel: 'T'.repeat(20),
        note: 'n'.repeat(500),
        items: [
          { menuItemId: PIZZA, quantity: 1, note: 'i'.repeat(200) },
          { menuItemId: SALAD, quantity: 50 },
        ],
      }),
    ).resolves.toEqual([]);
  });

  it('counts lengths in code points, like varchar(n): 20 emoji are a valid table label, 21 are not', async () => {
    await expect(failedFields({ tableLabel: '🍕'.repeat(20), items: items(1) })).resolves.toEqual([]);
    await expect(failedFields({ tableLabel: '🍕'.repeat(21), items: items(1) })).resolves.toEqual(['tableLabel']);
  });

  it.each([
    ['missing', {}],
    ['empty', { items: [] }],
    ['longer than 50', { items: items(51) }],
    ['not an array', { items: { menuItemId: PIZZA, quantity: 1 } }],
    ['null', { items: null }],
  ])('rejects items that are %s', async (_case, body) => {
    await expect(failedFields(body)).resolves.toEqual(expect.arrayContaining(['items']));
  });

  it.each([
    ['0', 0],
    ['51', 51],
    ['1.5', 1.5],
    ['a string', '2'],
  ])('rejects a quantity of %s', async (_case, quantity) => {
    await expect(failedFields({ items: [{ menuItemId: PIZZA, quantity }] })).resolves.toEqual(['items[0].quantity']);
  });

  it('rejects a menuItemId that is not a UUID, and a missing one', async () => {
    await expect(
      failedFields({ items: [{ menuItemId: 'pizza', quantity: 1 }, { quantity: 1 }] }),
    ).resolves.toEqual(['items[0].menuItemId', 'items[1].menuItemId']);
  });

  it('rejects texts that are too long', async () => {
    await expect(
      failedFields({
        tableLabel: 'T'.repeat(21),
        note: 'n'.repeat(501),
        items: [{ menuItemId: PIZZA, quantity: 1, note: 'i'.repeat(201) }],
      }),
    ).resolves.toEqual(['tableLabel', 'note', 'items[0].note']);
  });

  it('rejects a NUL character in tableLabel, note and an item note (PostgreSQL text cannot store it)', async () => {
    await expect(
      failedFields({
        tableLabel: 'T\u000012',
        note: 'no\u0000onions',
        items: [{ menuItemId: PIZZA, quantity: 1, note: '\u0000' }],
      }),
    ).resolves.toEqual(['tableLabel', 'note', 'items[0].note']);
  });

  it('rejects null for the optional texts: the contract type is string', async () => {
    await expect(
      failedFields({ tableLabel: null, note: null, items: [{ menuItemId: PIZZA, quantity: 1, note: null }] }),
    ).resolves.toEqual(['tableLabel', 'note', 'items[0].note']);
  });

  it('rejects unknown fields in the order and in an item (additionalProperties: false)', async () => {
    await expect(
      failedFields({ status: 'READY', items: [{ menuItemId: PIZZA, quantity: 1, price: 0 }] }),
    ).resolves.toEqual(expect.arrayContaining(['status', 'items[0].price']));
  });
});
