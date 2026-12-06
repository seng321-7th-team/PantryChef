/**
 * Name of the schemas that one test run's database suites create. Shared by test-database.ts
 * and global-teardown.ts (which runs outside Jest's test environment).
 */

/**
 * A run id is lowercase letters and digits, like the one global-setup.ts generates. This keeps
 * `%` and `_` out of the teardown LIKE pattern, so it can never match another run's schemas, and
 * keeps the schema name valid unquoted in `search_path`.
 */
const RUN_ID = /^[a-z0-9]{1,20}$/;
const LABEL = /^[a-z0-9_]{1,24}$/;

export function assertTestRunId(run: string): string {
  if (!RUN_ID.test(run)) {
    throw new Error(`PANTRYCHEF_TEST_RUN must be 1 to 20 lowercase letters or digits, got ${JSON.stringify(run)}`);
  }
  return run;
}

export function testRunSchema(run: string, label: string): string {
  if (!LABEL.test(label)) {
    throw new Error(`Test database label must be 1 to 24 lowercase letters, digits or _, got ${JSON.stringify(label)}`);
  }
  return `pantrychef_it_${assertTestRunId(run)}_${label}`;
}

/** LIKE pattern for all schemas of one test run (`_` escaped, so it only matches itself). */
export function testRunSchemaPattern(run: string): string {
  return String.raw`pantrychef\_it\_` + assertTestRunId(run) + String.raw`\_%`;
}
