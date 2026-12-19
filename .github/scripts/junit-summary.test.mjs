// Tests for junit-summary.mjs: node --test .github/scripts/junit-summary.test.mjs (run in ci.yml, S4-32).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ReportError, readJunitReport, renderSummary } from './junit-summary.mjs';

// The shape jest-junit writes for `npm run test:integration` (backend/package.json), with one failed and one skipped test.
const jestReport = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="PostgreSQL integration tests" tests="4" failures="1" errors="0" time="12.5">
  <testsuite name="test/integration/orders.integration.spec.ts" errors="0" failures="1" skipped="0" timestamp="2026-12-19T10:00:00" time="6.25" tests="2">
    <testcase classname="orders" name="creates an order &amp; reserves stock" time="0.5">
    </testcase>
    <testcase classname="orders" name="refuses a reused key" time="0.25">
      <failure>Error: expect(received).toBe(expected)

Expected: 409
Received: 201
    at Object.&lt;anonymous&gt; (test/integration/orders.integration.spec.ts:42:5)</failure>
      <failure>Second message of the same test</failure>
    </testcase>
  </testsuite>
  <testsuite name="test/integration/audit.integration.spec.ts" errors="0" failures="0" skipped="1" timestamp="2026-12-19T10:00:00" time="3" tests="2">
    <testcase classname="audit" name="writes an entry" time="0.1">
    </testcase>
    <testcase classname="audit" name="is skipped" time="0">
      <skipped/>
    </testcase>
  </testsuite>
</testsuites>
`;

// The shape of Playwright's junit reporter, for the E2E job.
const playwrightReport = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites id="" name="" tests="3" failures="1" skipped="1" errors="0" time="9.81">
<testsuite name="login.spec.ts" timestamp="2026-12-19T10:00:00.000Z" hostname="chromium" tests="3" failures="1" skipped="1" time="8.2" errors="0">
<testcase name="manager signs in" classname="login.spec.ts" time="2.1">
<properties>
<property name="owner" value="qa">
</property>
</properties>
</testcase>
<testcase name="wrong password" classname="login.spec.ts" time="3.4">
<failure message="login.spec.ts:20:5 wrong password" type="FAILURE">
<![CDATA[  Error: expect(page).toHaveURL(expected) <a> & ]]>
</failure>
<system-out>
<![CDATA[[chromium] wrong password]]>
</system-out>
</testcase>
<testcase name="staff page" classname="login.spec.ts" time="0">
<skipped>
</skipped>
</testcase>
</testsuite>
</testsuites>`;

const cases = '<testcase name="a"/><testcase name="b"/>';
const suite = (attributes = 'tests="2" failures="0" errors="0" skipped="0"', testcases = cases) =>
  `<testsuites name="t"><testsuite name="s.spec.ts" ${attributes}>${testcases}</testsuite></testsuites>`;
const rejects = (xml, message) => assert.throws(() => readJunitReport(xml), (error) => error instanceof ReportError && message.test(error.message));

describe('valid reports', () => {
  test('reads a jest-junit report', () => {
    assert.deepEqual(readJunitReport(jestReport), {
      title: 'PostgreSQL integration tests',
      time: 12.5,
      suites: [
        { name: 'test/integration/audit.integration.spec.ts', tests: 2, passed: 1, failed: 0, skipped: 1, time: 3 },
        { name: 'test/integration/orders.integration.spec.ts', tests: 2, passed: 1, failed: 1, skipped: 0, time: 6.25 },
      ],
    });
  });

  test('reads a Playwright report', () => {
    assert.deepEqual(readJunitReport(playwrightReport), {
      title: 'Tests',
      time: 9.81,
      suites: [{ name: 'login.spec.ts', tests: 3, passed: 1, failed: 1, skipped: 1, time: 8.2 }],
    });
  });

  test('reads a single <testsuite> as the root', () => {
    const report = readJunitReport('<testsuite name="s" tests="1" failures="0" errors="0" skipped="0" time="1.5"><testcase name="a"/></testsuite>');
    assert.deepEqual(report, { title: 's', time: 1.5, suites: [{ name: 's', tests: 1, passed: 1, failed: 0, skipped: 0, time: 1.5 }] });
  });

  test('counts errors as failed', () => {
    const [result] = readJunitReport(suite('tests="2" failures="0" errors="1" skipped="0"', '<testcase name="a"/><testcase name="b"><error/></testcase>')).suites;
    assert.equal(result.failed, 1);
  });

  test('accepts the extra test case jest-junit writes when an afterAll hook fails', () => {
    const hook = '<testcase name="Test execution failure: could be caused by test hooks like &apos;afterAll&apos;."><failure>{}</failure></testcase>';
    assert.equal(readJunitReport(suite(undefined, cases + hook)).suites[0].passed, 2);
  });

  test('accepts a byte order mark, comments, references and spaces around =', () => {
    const xml = `\uFEFF<?xml version="1.0"?>\n<!-- report -->\n<testsuites name = 'caf&#xE9; &#38; bar'>${suite().slice('<testsuites name="t">'.length)}\n<!-- end -->\n`;
    assert.equal(readJunitReport(xml).title, 'café & bar');
  });
});

describe('malformed XML', () => {
  test('refuses every truncated copy of a valid report', () => {
    const end = jestReport.indexOf('</testsuites>') + '</testsuites>'.length;
    for (let length = 0; length < end; length += 1) {
      assert.throws(() => readJunitReport(jestReport.slice(0, length)), ReportError, `cut after ${length} characters`);
    }
    assert.doesNotThrow(() => readJunitReport(jestReport.slice(0, end)));
  });

  for (const [problem, xml, message] of [
    ['an empty document', '', /No root element/],
    ['a closing tag that does not match', '<testsuites><testsuite></testsuites>', /<\/testsuites> does not close <testsuite>/],
    ['a closing tag without an opening tag', '<testsuites/></testsuite>', /has no opening tag/],
    ['an "&" that is not a reference', suite().replace('name="t"', 'name="a & b"'), /does not start a valid reference/],
    ['an unknown entity', suite().replace('name="t"', 'name="&nbsp;"'), /does not start a valid reference/],
    ['a character reference that is not a character', suite().replace('name="t"', 'name="&#0;"'), /not a valid character/],
    ['a second root element', suite() + suite(), /Second root element/],
    ['text after the root element', `${suite()} done`, /Text after the root element/],
    ['text before the root element', `report ${suite()}`, /Text before the root element/],
    ['an attribute twice', suite().replace('name="t"', 'name="t" name="u"'), /name appears twice/],
    ['an attribute without quotes', suite().replace('name="t"', 'name=t'), /not in quotes/],
    ['attributes without a space', suite().replace('name="t"', 'name="t"tests="2"'), /Expected a space/],
    ['"<" in an attribute value', suite().replace('name="t"', 'name="a<b"'), /"<" in the value of name/],
    ['a DOCTYPE', `<!DOCTYPE testsuites>${suite()}`, /DOCTYPE/],
    ['a character XML does not allow', suite().replace('name="t"', 'name="a\u0001b"'), /Character that XML does not allow/],
    ['"--" inside a comment', `<!-- a -- b -->${suite()}`, /"--" inside a comment/],
    ['an XML declaration that is not at the start', `\n<?xml version="1.0"?>${suite()}`, /not at the start/],
    ['CDATA outside the root element', `${suite()}<![CDATA[x]]>`, /CDATA outside the root element/],
  ]) {
    test(`refuses ${problem}`, () => rejects(xml, message));
  }

  test('says where the problem is', () => rejects('<testsuites>\n  <testsuite>\n</testsuites>', /line 3, column 1/));
});

describe('report data', () => {
  for (const value of ['', 'abc', '-1', '1.5', '1e3', ' 2', '0x10', '99999999999999999999']) {
    test(`refuses tests="${value}"`, () => rejects(suite(`tests="${value}" failures="0" errors="0" skipped="0"`), /is not a whole number of 0 or more/));
  }

  for (const key of ['tests', 'failures', 'errors', 'skipped']) {
    test(`refuses a test suite without ${key}`, () => {
      const attributes = ['tests="2"', 'failures="0"', 'errors="0"', 'skipped="0"'].filter((attribute) => !attribute.startsWith(key));
      rejects(suite(attributes.join(' ')), new RegExp(`has no ${key} count`));
    });
  }

  test('refuses a test suite without a name', () => rejects(suite().replace('name="s.spec.ts"', ''), /<testsuite> \(line 1\) has no name/));
  test('refuses a time that is not a number', () => rejects(suite('tests="2" failures="0" errors="0" skipped="0" time="soon"'), /not a number of seconds/));
  test('refuses another root element', () => rejects('<html><body/></html>', /root element is <html>/));
  test('refuses a report without test suites', () => rejects('<testsuites name="t"></testsuites>', /has no <testsuite>/));

  test('refuses more failed and skipped tests than tests', () =>
    rejects(suite('tests="1" failures="1" errors="0" skipped="1"'), /has 1 failures, 0 errors and 1 skipped, more than its 1 tests/));
  test('refuses fewer test cases than tests', () => rejects(suite('tests="3" failures="0" errors="0" skipped="0"'), /counts 3 passed but has only 2/));
  test('refuses failures without a failed test case', () =>
    rejects(suite('tests="2" failures="1" errors="0" skipped="0"'), /counts 1 failures but has only 0/));
  test('refuses skipped tests without a skipped test case', () =>
    rejects(suite('tests="2" failures="0" errors="0" skipped="2"'), /counts 2 skipped but has only 0/));
  test('refuses passed tests that are all failed test cases', () =>
    rejects(suite(undefined, '<testcase name="a"><failure/></testcase><testcase name="b"><failure/></testcase>'), /counts 2 passed but has only 0/));
  test('refuses totals that are not the sum of the test suites', () => {
    rejects(jestReport.replace('tests="4"', 'tests="5"'), /tests="5" .* is not the sum of its test suites \(4\)/);
    rejects(jestReport.replace('failures="1" errors="0" time="12.5"', 'failures="0" errors="0" time="12.5"'), /failures="0" .* not the sum/);
    rejects(playwrightReport.replace('skipped="1" errors="0" time="9.81"', 'skipped="0" errors="0" time="9.81"'), /skipped="0" .* not the sum/);
  });
});

test('renders the summary table', () => {
  const env = { HEAD_SHA: 'abc123', GITHUB_SHA: 'def456', GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'o/r', GITHUB_RUN_ID: '42', GITHUB_RUN_ATTEMPT: '2' };
  assert.equal(
    renderSummary(readJunitReport(jestReport), env),
    [
      '### PostgreSQL integration tests',
      '',
      'Commit `abc123`, tested as merge commit `def456`, [CI run 42](https://github.com/o/r/actions/runs/42), attempt 2',
      '',
      '| File | Tests | Passed | Failed | Skipped | Time |',
      '| --- | --- | --- | --- | --- | --- |',
      '| **All 2 files** | 4 | 2 | 1 | 1 | 12.5 s |',
      '| `test/integration/audit.integration.spec.ts` | 2 | 1 | 0 | 1 | 3.0 s |',
      '| `test/integration/orders.integration.spec.ts` | 2 | 1 | 1 | 0 | 6.3 s |',
      '',
    ].join('\n'),
  );
});

describe('command line', () => {
  const script = fileURLToPath(new URL('junit-summary.mjs', import.meta.url));
  const folder = mkdtempSync(join(tmpdir(), 'junit-summary-'));
  after(() => rmSync(folder, { recursive: true, force: true }));
  const run = (name, content) => {
    const file = join(folder, name);
    if (content !== undefined) writeFileSync(file, content);
    return spawnSync(process.execPath, [script, file], { encoding: 'utf8', env: { PATH: process.env.PATH } });
  };

  test('prints the table and exits with 0 for a valid report', () => {
    const result = run('valid.xml', jestReport);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /\| \*\*All 2 files\*\* \| 4 \| 2 \| 1 \| 1 \| 12.5 s \|/);
  });

  test('fails when the report was not created', () => {
    const result = run('missing.xml');
    assert.equal(result.status, 1);
    assert.match(result.stdout, /### Test report missing\n\n`.*missing.xml` was not created./);
    assert.match(result.stderr, /::error title=Test report missing::/);
  });

  test('fails when the report is empty', () => {
    const result = run('empty.xml', ' \n');
    assert.equal(result.status, 1);
    assert.match(result.stdout, /`.*empty.xml` is empty./);
  });

  test('fails and keeps the reason in the Markdown when the report is invalid', () => {
    const result = run('truncated.xml', jestReport.slice(0, 600));
    assert.equal(result.status, 1);
    assert.match(result.stdout, /### Test report invalid\n\n`.*truncated.xml` is not a valid JUnit report: .*the report ends too early/);
    assert.match(result.stderr, /::error title=Test report invalid::.*truncated.xml: /);
  });

  test('fails when no test passed', () => {
    const result = run('skipped.xml', suite('tests="1" failures="0" errors="0" skipped="1"', '<testcase name="a"><skipped/></testcase>'));
    assert.equal(result.status, 1);
    assert.match(result.stdout, /\| \*\*All 1 files\*\* \| 1 \| 0 \| 0 \| 1 \|/);
    assert.match(result.stderr, /::error title=t::No test passed, 1 were skipped./);
  });
});
