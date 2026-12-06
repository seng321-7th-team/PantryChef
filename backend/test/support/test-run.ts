/**
 * Name of the schemas that one test run's database suites create. Shared by test-database.ts
 * and global-teardown.ts (which runs outside Jest's test environment).
 */
export function testRunSchema(run: string, label: string): string {
  return `pantrychef_it_${run}_${label}`;
}

/** LIKE pattern for all schemas of one test run (`_` escaped, so it only matches itself). */
export function testRunSchemaPattern(run: string): string {
  return String.raw`pantrychef\_it\_` + run + String.raw`\_%`;
}
