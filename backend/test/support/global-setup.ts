/**
 * Jest globalSetup: gives this test run an id. Database suites name their schemas after it
 * (test-database.ts), and global-teardown.ts drops exactly those schemas after the last suite.
 * Test workers start after this runs, so they inherit the variable.
 */
export default function globalSetup(): void {
  process.env.PANTRYCHEF_TEST_RUN ??= `run${Date.now().toString(36)}${Math.floor(Math.random() * 36 ** 4).toString(36)}`;
}
