import { finalIngredientDefinitions } from './final-ingredient-definitions';
import {
  assertFinalDatabase,
  demoIngredientDefinitions,
  FINAL_ENVIRONMENTS,
  requireFinalEnvironment,
  type FinalEnvironment,
} from './final-demo-seed';

describe('Final Sprint demo seed safety and definitions', () => {
  const environments: FinalEnvironment[] = [
    'jury',
    'e2e',
    'performance',
  ];

  it.each(environments)(
    'accepts the explicitly supported environment: %s',
    (environment) => {
      expect(requireFinalEnvironment(environment)).toBe(environment);
    },
  );

  it.each([
    undefined,
    '',
    'production',
    'development',
    'sprint-3',
    'JURY',
  ])('rejects unsupported environment: %s', (environment) => {
    expect(() => requireFinalEnvironment(environment)).toThrow(
      'FINAL_FIXTURE_ENV must be jury, e2e or performance.',
    );
  });

  it.each(environments)(
    'accepts only the dedicated database for %s',
    (environment) => {
      expect(() =>
        assertFinalDatabase(
          environment,
          FINAL_ENVIRONMENTS[environment],
        ),
      ).not.toThrow();
    },
  );

  const mismatches = environments.flatMap((environment) =>
    environments
      .filter((other) => other !== environment)
      .map((other) => ({
        environment,
        database: FINAL_ENVIRONMENTS[other],
      })),
  );

  it.each(mismatches)(
    'rejects $database for $environment',
    ({ environment, database }) => {
      expect(() =>
        assertFinalDatabase(environment, database),
      ).toThrow('Unexpected database for Final fixture environment');
    },
  );

  it.each([
    'pantrychef',
    'postgres',
    'pantrychef_s3_demo_final',
    'pantrychef_s3_demo_video',
    'pantrychef_s4_fixture_test',
  ])('rejects unrelated database: %s', (database) => {
    for (const environment of environments) {
      expect(() =>
        assertFinalDatabase(environment, database),
      ).toThrow('Unexpected database for Final fixture environment');
    }
  });

  it('defines exactly 51 active low-stock ingredients', () => {
    const lowStock = demoIngredientDefinitions().filter(
      (item) => item.active && item.onHand <= 200,
    );

    expect(lowStock).toHaveLength(51);

    for (const item of lowStock) {
      expect(item.onHand).toBe(100);
    }
  });

  it('defines exactly 53 case-insensitively unique ingredients', () => {
    const definitions = demoIngredientDefinitions();

    expect(definitions).toHaveLength(53);

    expect(
      new Set(definitions.map((item) => item.name.toLowerCase())).size,
    ).toBe(53);
  });

  it('defines one sufficient-stock and one inactive control', () => {
    const definitions = demoIngredientDefinitions();

    expect(definitions.filter((item) => item.active && item.onHand > 200))
      .toEqual([
        {
          name: 'S4 Demo Sufficient Stock',
          onHand: 500,
          active: true,
        },
      ]);

    expect(definitions.filter((item) => !item.active)).toEqual([
      {
        name: 'S4 Demo Inactive Low Stock',
        onHand: 0,
        active: false,
      },
    ]);
  });

  it('shares ingredient definitions while preserving fixture names', () => {
    const demo = demoIngredientDefinitions();
    const test = finalIngredientDefinitions('S4 Fixture');

    expect(test).toHaveLength(53);

    expect(test).toEqual(
      demo.map((item) => ({
        ...item,
        name: item.name.replace('S4 Demo', 'S4 Fixture'),
      })),
    );

    expect(new Set([...demo, ...test].map((item) => item.name)).size)
      .toBe(106);
  });

  it('produces deterministic independent fixture definitions', () => {
    const first = demoIngredientDefinitions();
    const second = demoIngredientDefinitions();

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    first[0].onHand = 999;

    expect(second[0].onHand).toBe(100);
    expect(demoIngredientDefinitions()[0].onHand).toBe(100);
  });
});
