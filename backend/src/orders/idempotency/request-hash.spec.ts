import { canonicalJson, requestHash } from './request-hash';

const PIZZA = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01';
const SALAD = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c02';

/** A validated `OrderCreate` body as the DTO holds it. */
function order(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    tableLabel: 'T12',
    items: [
      { menuItemId: PIZZA, quantity: 2, note: 'Extra crispy' },
      { menuItemId: SALAD, quantity: 1 },
    ],
    ...overrides,
  };
}

describe('canonicalJson', () => {
  it('sorts object keys at every level and keeps array order', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, 1, 2], c: 'x' } })).toBe('{"a":{"c":"x","d":[3,1,2]},"b":1}');
  });

  it('gives the same text whatever order the keys were written in, also inside items', () => {
    const reordered = {
      items: [
        { note: 'Extra crispy', quantity: 2, menuItemId: PIZZA },
        { quantity: 1, menuItemId: SALAD },
      ],
      tableLabel: 'T12',
    };

    expect(canonicalJson(reordered)).toBe(canonicalJson(order()));
  });

  it('leaves out undefined properties, so an absent optional field and an undefined one are equal', () => {
    expect(canonicalJson(order({ note: undefined }))).toBe(canonicalJson(order()));
    expect(canonicalJson({ a: 1, b: undefined, c: () => 1, d: Symbol('s') })).toBe('{"a":1}');
  });

  it('treats a DTO class instance like a plain object with the same fields', () => {
    class OrderItemInputDto {
      constructor(
        readonly menuItemId: string,
        readonly quantity: number,
      ) {}
    }

    expect(canonicalJson([new OrderItemInputDto(SALAD, 1)])).toBe(canonicalJson([{ quantity: 1, menuItemId: SALAD }]));
  });

  it('follows JSON.stringify for everything else', () => {
    expect(canonicalJson([undefined, null, 1.5, true, 'é"\n'])).toBe('[null,null,1.5,true,"é\\"\\n"]');
    expect(canonicalJson({ at: new Date('2026-12-04T10:00:00Z') })).toBe('{"at":"2026-12-04T10:00:00.000Z"}');
    expect(canonicalJson({ n: Number.NaN })).toBe('{"n":null}');
    expect(canonicalJson('text')).toBe('"text"');
  });

  it('sorts keys by UTF-16 code unit, so upper case comes before lower case', () => {
    expect(canonicalJson({ b: 1, B: 2, a: 3, Ä: 4 })).toBe('{"B":2,"a":3,"b":1,"Ä":4}');
  });

  it('rejects values that are not JSON', () => {
    expect(() => canonicalJson(undefined)).toThrow(TypeError);
    expect(() => canonicalJson(() => 1)).toThrow(TypeError);
    expect(() => canonicalJson({ big: 1n })).toThrow(TypeError);
  });
});

describe('requestHash', () => {
  it('is the 32-byte SHA-256 of the canonical JSON in UTF-8', () => {
    // SHA-256("{}"), a published test value.
    expect(requestHash({}).toString('hex')).toBe('44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a');
    expect(requestHash(order())).toHaveLength(32);
  });

  it('does not change with key order', () => {
    const reordered = { items: order().items, tableLabel: 'T12' };

    expect(requestHash(reordered).equals(requestHash(order()))).toBe(true);
  });

  it('changes when the items are reordered', () => {
    const [pizza, salad] = order().items as unknown[];

    expect(requestHash(order({ items: [salad, pizza] })).equals(requestHash(order()))).toBe(false);
  });

  it.each([
    ['a quantity', order({ items: [{ menuItemId: PIZZA, quantity: 3, note: 'Extra crispy' }, { menuItemId: SALAD, quantity: 1 }] })],
    ['a note', order({ items: [{ menuItemId: PIZZA, quantity: 2 }, { menuItemId: SALAD, quantity: 1 }] })],
    ['the table label', order({ tableLabel: 'T13' })],
    ['an added optional field', order({ note: 'Birthday' })],
    ['a number sent as a string', order({ items: [{ menuItemId: PIZZA, quantity: '2', note: 'Extra crispy' }, { menuItemId: SALAD, quantity: 1 }] })],
  ])('changes with %s', (_case, changed) => {
    expect(requestHash(changed).equals(requestHash(order()))).toBe(false);
  });
});
