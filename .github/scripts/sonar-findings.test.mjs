// Tests for sonar-findings.mjs: node --test .github/scripts/sonar-findings.test.mjs (run in ci.yml, S4-33).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countProblem, differentFindings, listFindings, owner } from './sonar-findings.mjs';

const BASELINE_TIME = Date.parse('2026-12-16T12:00:00+0000');
const issue = (key, file, more = {}) => ({
  key,
  component: `seng321-7th-team_PantryChef:${file}`,
  line: 1,
  rule: 'rule:S1',
  creationDate: '2026-12-10T12:00:00+0000',
  issueStatus: 'OPEN',
  ...more,
});
const later = { creationDate: '2026-12-18T12:00:00+0000' };
const sample = [
  issue('e', 'frontend/src/b.ts', later),
  issue('d', 'backend/src/a.ts', { issueStatus: 'FIXED', closeDate: '2026-12-17T12:00:00+0000' }),
  issue('c', 'frontend/src/B.ts', { line: 10 }),
  issue('b', 'frontend/src/B.ts', { line: 9, issueStatus: 'CONFIRMED' }),
  issue('a', 'docker-compose.yml', { issueStatus: 'FALSE_POSITIVE' }),
  issue('f', 'frontend/src/c.ts', { issueStatus: 'ACCEPTED' }),
  issue('old', 'backend/src/old.ts', { issueStatus: 'FIXED', closeDate: '2026-12-16T12:00:00+0000' }),
];
const measures = (baseline, value) => [
  { key: 'bugs', baseline: '1', value: '0' },
  { key: 'vulnerabilities', baseline: '0', value: '0' },
  { key: 'code_smells', baseline: String(baseline - 1), value: String(value) },
];

test('every folder has an owner', () => {
  assert.equal(owner('frontend/src/App.tsx'), 'Tuğçe (S4-40)');
  for (const file of ['backend/src/main.ts', 'backend/test/x.spec.ts', 'api/openapi.yaml'])
    assert.equal(owner(file), 'Ayşe (S4-20)');
  for (const file of ['docker-compose.yml', 'backend/Dockerfile', '.github/workflows/ci.yml'])
    assert.equal(owner(file), 'Emre (S4-30)');
});

test('findings have a decision and the same order for every input order', () => {
  const findings = listFindings(sample, BASELINE_TIME);
  assert.deepEqual(
    findings.map(({ key, decision, inBaseline }) => [key, decision, inBaseline]),
    [
      ['f', 'Accepted', true],
      ['a', 'False positive', true],
      ['d', 'Fixed', true],
      ['b', 'Open', true],
      ['c', 'Open', true],
      ['e', 'Open', false],
    ],
  );
  assert.deepEqual(listFindings([...sample].reverse(), BASELINE_TIME), findings);
});

test('findings without a line come first and equal places are ordered by key', () => {
  const file = 'backend/src/a.ts';
  const mixed = [issue('z', file), issue('y', file), issue('x', file, { line: undefined })];
  assert.deepEqual(
    listFindings(mixed, BASELINE_TIME).map(({ key }) => key),
    ['x', 'y', 'z'],
  );
});

test('two branches are compared by the place and decision of what is left', () => {
  const findings = listFindings(sample, BASELINE_TIME);
  // A branch that was first analyzed after the fix: other keys and no fixed finding
  const branch = sample
    .filter(({ issueStatus }) => issueStatus !== 'FIXED')
    .map((one) => ({ ...one, key: `m${one.key}` }));
  assert.deepEqual(differentFindings(findings, listFindings(branch, BASELINE_TIME)), []);

  const reopened = branch.map((one) => (one.key === 'mf' ? { ...one, issueStatus: 'OPEN' } : one));
  assert.deepEqual(differentFindings(findings, listFindings(reopened, BASELINE_TIME)), [
    'Accepted: rule:S1 frontend/src/c.ts:1',
    'Open: rule:S1 frontend/src/c.ts:1',
  ]);
  assert.deepEqual(differentFindings(findings, listFindings(branch.slice(1), BASELINE_TIME)), [
    'Open: rule:S1 frontend/src/b.ts:1',
  ]);
});

test('a list that does not match the measured counts is refused', () => {
  const findings = listFindings(sample, BASELINE_TIME);
  assert.equal(countProblem(findings, measures(5, 3)), undefined);
  assert.equal(countProblem(findings, measures(6, 3)), '5 baseline issues in the list, 6 measured.');
  assert.equal(countProblem(findings, measures(5, 2)), '3 open issues in the list, 2 measured.');
});
