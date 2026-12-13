import { describe, expect, it } from 'vitest';
import { ApiProblemError, NetworkError, UnexpectedResponseError } from '../../api/errors';
import type { Problem, Unit } from '../../api/types';
import {
  describeCreateFailure,
  DUPLICATE_NAME,
  THRESHOLD_NOT_A_NUMBER,
  toIngredientCreate,
  validateIngredientForm,
} from './ingredientForm';

function problemError(status: number, code: string, extra: Partial<Problem> = {}) {
  return new ApiProblemError(status, {
    type: 'about:blank',
    title: `Title ${status}`,
    status,
    code,
    ...extra,
  });
}

describe('toIngredientCreate', () => {
  it('builds the POST /ingredients body with a number threshold', () => {
    expect(
      toIngredientCreate({
        name: 'Bulgur',
        unit: 'g',
        lowStockThreshold: '2000',
      }),
    ).toEqual({
      ok: true,
      body: {
        name: 'Bulgur',
        unit: 'g',
        lowStockThreshold: 2000,
      },
    });

    expect(
      toIngredientCreate({
        name: 'Oil',
        unit: 'ml',
        lowStockThreshold: ' 0.5 ',
      }),
    ).toEqual({
      ok: true,
      body: {
        name: 'Oil',
        unit: 'ml',
        lowStockThreshold: 0.5,
      },
    });
  });

  it('keeps payload construction separate from input validation', () => {
    expect(
      toIngredientCreate({
        name: '  ',
        unit: 'piece',
        lowStockThreshold: '-1',
      }),
    ).toEqual({
      ok: true,
      body: {
        name: '  ',
        unit: 'piece',
        lowStockThreshold: -1,
      },
    });
  });

  it.each(['', '   ', 'abc', 'Infinity', '1e999'])(
    'does not turn %j into 0 or NaN',
    (text) => {
      expect(
        toIngredientCreate({
          name: 'Bulgur',
          unit: 'g',
          lowStockThreshold: text,
        }),
      ).toEqual({
        ok: false,
        errors: {
          lowStockThreshold: THRESHOLD_NOT_A_NUMBER,
        },
      });
    },
  );
});

describe('validateIngredientForm (S3-05)', () => {
  const validValues = {
    name: 'Bulgur',
    unit: 'g' as Unit,
    lowStockThreshold: '2000',
  };

  it('accepts a valid ingredient form', () => {
    expect(validateIngredientForm(validValues)).toEqual({});
  });

  describe('ingredient name validation', () => {
    it.each(['', ' ', '   ', '\t\n'])(
      'rejects an empty or whitespace-only name %j',
      (name) => {
        expect(
          validateIngredientForm({
            ...validValues,
            name,
          }),
        ).toEqual({
          name: 'Name is required.',
        });
      },
    );

    it('accepts a one-character name', () => {
      expect(
        validateIngredientForm({
          ...validValues,
          name: 'A',
        }),
      ).toEqual({});
    });

    it('accepts a name containing exactly 100 characters', () => {
      expect(
        validateIngredientForm({
          ...validValues,
          name: 'A'.repeat(100),
        }),
      ).toEqual({});
    });

    it('rejects a name containing 101 characters', () => {
      expect(
        validateIngredientForm({
          ...validValues,
          name: 'A'.repeat(101),
        }),
      ).toEqual({
        name: 'Name must be 100 characters or fewer.',
      });
    });

    it('accepts surrounding whitespace on a valid name', () => {
      expect(
        validateIngredientForm({
          ...validValues,
          name: '  Tomato  ',
        }),
      ).toEqual({});
    });

    it('checks the name length after trimming whitespace', () => {
      expect(
        validateIngredientForm({
          ...validValues,
          name: `  ${'A'.repeat(100)}  `,
        }),
      ).toEqual({});
    });

    it('rejects a trimmed name longer than 100 characters', () => {
      expect(
        validateIngredientForm({
          ...validValues,
          name: `  ${'A'.repeat(101)}  `,
        }),
      ).toEqual({
        name: 'Name must be 100 characters or fewer.',
      });
    });

    it('accepts Turkish characters in an ingredient name', () => {
      expect(
        validateIngredientForm({
          ...validValues,
          name: 'Çörek otu',
        }),
      ).toEqual({});
    });

    it('counts Unicode code points instead of UTF-16 code units', () => {
      expect(
        validateIngredientForm({
          ...validValues,
          name: '🍅'.repeat(100),
        }),
      ).toEqual({});

      expect(
        validateIngredientForm({
          ...validValues,
          name: '🍅'.repeat(101),
        }),
      ).toEqual({
        name: 'Name must be 100 characters or fewer.',
      });
    });
  });

  describe('measurement unit validation', () => {
    it.each(['g', 'ml', 'piece'] as const)(
      'accepts the supported unit %s',
      (unit) => {
        expect(
          validateIngredientForm({
            ...validValues,
            unit,
          }),
        ).toEqual({});
      },
    );

    it.each(['', 'kg', 'l', 'G', 'unknown'])(
      'rejects the unsupported unit %j',
      (unit) => {
        expect(
          validateIngredientForm({
            ...validValues,
            unit: unit as Unit,
          }),
        ).toEqual({
          unit: 'Select a valid measurement unit.',
        });
      },
    );
  });

  describe('low-stock threshold validation', () => {
    it.each(['0', '1', '2000', '0.5', '12.75', ' 5 '])(
      'accepts the non-negative finite threshold %j',
      (lowStockThreshold) => {
        expect(
          validateIngredientForm({
            ...validValues,
            lowStockThreshold,
          }),
        ).toEqual({});
      },
    );

    it.each(['', '   ', 'abc', 'NaN', 'Infinity', '-Infinity', '1e999'])(
      'rejects the missing or non-finite threshold %j',
      (lowStockThreshold) => {
        expect(
          validateIngredientForm({
            ...validValues,
            lowStockThreshold,
          }),
        ).toEqual({
          lowStockThreshold: THRESHOLD_NOT_A_NUMBER,
        });
      },
    );

    it.each(['-1', '-0.5', '-100'])(
      'rejects the negative threshold %j',
      (lowStockThreshold) => {
        expect(
          validateIngredientForm({
            ...validValues,
            lowStockThreshold,
          }),
        ).toEqual({
          lowStockThreshold: 'Must be 0 or more.',
        });
      },
    );
  });

  it('reports errors for all invalid fields together', () => {
    expect(
      validateIngredientForm({
        name: '   ',
        unit: 'kg' as Unit,
        lowStockThreshold: '-5',
      }),
    ).toEqual({
      name: 'Name is required.',
      unit: 'Select a valid measurement unit.',
      lowStockThreshold: 'Must be 0 or more.',
    });
  });

  it('does not mutate the submitted form values', () => {
    const values = Object.freeze({
      name: '  Tomato  ',
      unit: 'g' as Unit,
      lowStockThreshold: ' 5 ',
    });

    expect(validateIngredientForm(values)).toEqual({});

    expect(values).toEqual({
      name: '  Tomato  ',
      unit: 'g',
      lowStockThreshold: ' 5 ',
    });
  });

  it('does not include opening stock in the ingredient creation payload', () => {
    expect(validateIngredientForm(validValues)).toEqual({});

    expect(toIngredientCreate(validValues)).toEqual({
      ok: true,
      body: {
        name: 'Bulgur',
        unit: 'g',
        lowStockThreshold: 2000,
      },
    });
  });
});

describe('describeCreateFailure', () => {
  it('puts 409 DUPLICATE_RESOURCE under Name (scr-04f)', () => {
    expect(
      describeCreateFailure(
        problemError(409, 'DUPLICATE_RESOURCE'),
      ),
    ).toEqual({
      fields: {
        name: DUPLICATE_NAME,
      },
    });
  });

  it('puts contract field errors under their fields when the field name matches exactly', () => {
    const error = problemError(422, 'VALIDATION_FAILED', {
      errors: [
        {
          field: 'name',
          message: 'Name is required.',
        },
        {
          field: 'lowStockThreshold',
          message: 'Must be 0 or more.',
        },
      ],
    });

    expect(describeCreateFailure(error)).toEqual({
      fields: {
        name: 'Name is required.',
        lowStockThreshold: 'Must be 0 or more.',
      },
    });
  });

  it('lists field errors with another field spelling above the form instead of guessing', () => {
    const error = problemError(400, 'VALIDATION_FAILED', {
      errors: [
        {
          field: 'name',
          message: 'Too long.',
        },
        {
          field: '$.unit',
          message: 'Unknown unit.',
        },
      ],
    });

    expect(describeCreateFailure(error)).toEqual({
      fields: {
        name: 'Too long.',
      },
      notice: {
        title: 'The ingredient was not created.',
        detail: '$.unit: Unknown unit.',
        code: 'VALIDATION_FAILED',
      },
    });
  });

  it('shows the server text and code for other rejections, such as 403', () => {
    const error = problemError(403, 'FORBIDDEN', {
      detail: 'Only managers can create ingredients.',
    });

    expect(describeCreateFailure(error)).toEqual({
      fields: {},
      notice: {
        title: 'The ingredient was not created.',
        detail: 'Only managers can create ingredients.',
        code: 'FORBIDDEN',
      },
    });
  });

  it.each([
    ['no response', new NetworkError()],
    ['a 5xx answer', problemError(500, 'INTERNAL_ERROR')],
    [
      'an unreadable 2xx answer',
      new UnexpectedResponseError(
        201,
        'Response body is not valid JSON',
      ),
    ],
  ])('says the ingredient may exist after %s', (_label, error) => {
    expect(describeCreateFailure(error).notice?.title).toBe(
      'The ingredient may have been created.',
    );

    expect(describeCreateFailure(error).fields).toEqual({});
  });
});
