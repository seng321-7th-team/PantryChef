import { assertTestRunId, testRunSchema, testRunSchemaPattern } from './test-run';

describe('test run schema names', () => {
  it('names a suite schema after the run and the label', () => {
    expect(testRunSchema('run1abc', 'audit_logs')).toBe('pantrychef_run_run1abc_audit_logs');
  });

  it('builds a LIKE pattern that matches only schemas of the same run', () => {
    expect(testRunSchemaPattern('run1abc')).toBe(String.raw`pantrychef\_run\_run1abc\_%`);
  });

  it.each(['run%', 'run_1', 'Run1', 'run-1', 'run 1', '', 'a'.repeat(21)])('rejects the run id %j', (run) => {
    expect(() => assertTestRunId(run)).toThrow('PANTRYCHEF_TEST_RUN must be');
    expect(() => testRunSchemaPattern(run)).toThrow('PANTRYCHEF_TEST_RUN must be');
    expect(() => testRunSchema(run, 'audit')).toThrow('PANTRYCHEF_TEST_RUN must be');
  });

  it.each(['Audit', 'audit-logs', '', 'a'.repeat(25)])('rejects the label %j', (label) => {
    expect(() => testRunSchema('run1abc', label)).toThrow('Test database label must be');
  });
});
