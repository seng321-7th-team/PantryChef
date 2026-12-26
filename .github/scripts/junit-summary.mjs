// Checks a JUnit report and prints it as Markdown: node junit-summary.mjs <report.xml>
// REPORT_TITLE sets the heading; without it the name of the root element is used (Playwright leaves it empty).
// Used in ci.yml for the job summary and for the readable copy in the artifact (S4-32). Reads the reports
// of jest-junit and Playwright. Exits with 1 when the report is missing or empty, is not well-formed XML,
// has a count that is missing, is not a whole number or does not add up, has test cases that do not match
// the counts (see readSuite), or when no test passed (a run in which every test is skipped has no failures
// either). Tests: junit-summary.test.mjs
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export class ReportError extends Error {}

const SPACE = /[ \t\r\n]*/y;
const NAME = /[A-Za-z_:][\w.:-]*/y;
const BAD_CHARACTER = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/;
const REFERENCE = /&(?:(lt|gt|amp|quot|apos)|#(\d+)|#x([\da-fA-F]+));/y;
const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

// A small strict XML reader for test reports: elements, attributes, text, comments, CDATA and the XML
// declaration. There is no DTD support, so a DOCTYPE is refused. Returns the root element as
// { name, attributes, children, line }, where children holds only the child elements.
export function parseXml(xml) {
  let pos = xml.startsWith('\uFEFF') ? 1 : 0;
  const start = pos;
  const stack = [];
  let root;

  const newlines = [];
  for (let at = xml.indexOf('\n'); at !== -1; at = xml.indexOf('\n', at + 1)) newlines.push(at);
  const lineAt = (at) => {
    let [low, high] = [0, newlines.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (newlines[middle] < at) low = middle + 1;
      else high = middle;
    }
    return low + 1;
  };
  const fail = (message, at = pos) => {
    const column = at - xml.lastIndexOf('\n', at - 1);
    throw new ReportError(`${message} (line ${lineAt(at)}, column ${column})`);
  };
  const read = (regex) => {
    regex.lastIndex = pos;
    const found = regex.exec(xml)?.[0] ?? '';
    pos += found.length;
    return found;
  };
  const readName = (what) => read(NAME) || fail(pos >= xml.length ? 'The report ends too early' : `Expected ${what}`);
  const expect = (text) => {
    if (!xml.startsWith(text, pos)) fail(pos >= xml.length ? 'The report ends too early' : `Expected "${text}"`);
    pos += text.length;
  };
  const decode = (text, offset) => {
    let result = '';
    let from = 0;
    for (let amp = text.indexOf('&'); amp !== -1; amp = text.indexOf('&', from)) {
      REFERENCE.lastIndex = amp;
      const [reference, entity, decimal, hex] = REFERENCE.exec(text) ?? [];
      if (!reference) fail('"&" that does not start a valid reference', offset + amp);
      const code = decimal === undefined && hex === undefined ? 0 : Number.parseInt(decimal ?? hex, decimal === undefined ? 16 : 10);
      if (!entity && (code === 0 || code > 0x10ffff)) fail(`${reference} is not a valid character`, offset + amp);
      result += text.slice(from, amp) + (entity ? ENTITIES[entity] : String.fromCodePoint(code));
      from = amp + reference.length;
    }
    return result + text.slice(from);
  };
  const text = (end) => {
    const content = xml.slice(pos, end);
    if (stack.length === 0) {
      const other = content.search(/[^ \t\r\n]/);
      if (other !== -1) fail(root ? 'Text after the root element' : 'Text before the root element', pos + other);
    } else {
      if (content.includes(']]>')) fail('"]]>" in text', pos + content.indexOf(']]>'));
      decode(content, pos);
    }
    pos = end;
  };
  const skipTo = (close, what) => {
    const end = xml.indexOf(close, pos);
    if (end === -1) fail(`${what} is not closed`);
    const inside = xml.slice(pos, end);
    pos = end + close.length;
    return inside;
  };
  const startTag = () => {
    const tagStart = pos;
    pos += 1;
    const element = { name: readName('an element name'), attributes: {}, children: [], line: lineAt(tagStart) };
    for (;;) {
      const space = read(SPACE);
      if (xml.startsWith('/>', pos) || xml[pos] === '>') break;
      if (pos >= xml.length) fail('The report ends inside a tag');
      if (!space) fail('Expected a space, ">" or "/>"');
      const name = readName('an attribute name');
      read(SPACE);
      expect('=');
      read(SPACE);
      const quote = xml[pos];
      if (quote !== '"' && quote !== "'") fail(`The value of ${name} is not in quotes`);
      const end = xml.indexOf(quote, pos + 1);
      if (end === -1) fail(`The value of ${name} is not closed`);
      const raw = xml.slice(pos + 1, end);
      if (raw.includes('<')) fail(`"<" in the value of ${name}`, pos + 1 + raw.indexOf('<'));
      if (Object.hasOwn(element.attributes, name)) fail(`${name} appears twice`);
      element.attributes[name] = decode(raw, pos + 1);
      pos = end + 1;
    }
    const selfClosing = xml.startsWith('/>', pos);
    pos += selfClosing ? 2 : 1;
    if (stack.length > 0) stack.at(-1).children.push(element);
    else if (root) fail('Second root element', tagStart);
    else root = element;
    if (!selfClosing) stack.push(element);
  };
  const endTag = () => {
    const tagStart = pos;
    pos += 2;
    const name = readName('an element name');
    read(SPACE);
    expect('>');
    const open = stack.pop();
    if (!open) fail(`</${name}> has no opening tag`, tagStart);
    if (open.name !== name) fail(`</${name}> does not close <${open.name}> from line ${open.line}`, tagStart);
  };

  const bad = xml.search(BAD_CHARACTER);
  if (bad !== -1) fail('Character that XML does not allow', bad);
  while (pos < xml.length) {
    const lt = xml.indexOf('<', pos);
    text(lt === -1 ? xml.length : lt);
    if (lt === -1) break;
    if (xml.startsWith('<!--', pos)) {
      pos += 4;
      if (skipTo('-->', 'Comment').includes('--')) fail('"--" inside a comment');
    } else if (xml.startsWith('<![CDATA[', pos)) {
      if (stack.length === 0) fail('CDATA outside the root element');
      skipTo(']]>', 'CDATA section');
    } else if (xml.startsWith('<?', pos)) {
      const at = pos;
      pos += 2;
      if (readName('a processing instruction name').toLowerCase() === 'xml' && at !== start) {
        fail('The XML declaration is not at the start', at);
      }
      skipTo('?>', 'Processing instruction');
    } else if (xml.startsWith('<!', pos)) {
      fail('DOCTYPE and other declarations are not supported');
    } else if (xml.startsWith('</', pos)) {
      endTag();
    } else {
      startTag();
    }
  }
  if (stack.length > 0) {
    const open = stack.at(-1);
    fail(`<${open.name}> from line ${open.line} is not closed: the report ends too early`, xml.length);
  }
  if (!root) fail('No root element', xml.length);
  return root;
}

const WHOLE_NUMBER = /^\d+$/;
const SECONDS = /^\d+(\.\d+)?(e[+-]?\d+)?$/i;
const label = (element) => `<${element.name}${element.attributes.name ? ` name="${element.attributes.name}"` : ''}> (line ${element.line})`;

const count = (element, key) => {
  const value = element.attributes[key];
  if (value === undefined) throw new ReportError(`${label(element)} has no ${key} count`);
  if (!WHOLE_NUMBER.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new ReportError(`${key}=${JSON.stringify(value)} in ${label(element)} is not a whole number of 0 or more`);
  }
  return Number(value);
};
const seconds = (element) => {
  const value = element.attributes.time;
  if (value === undefined) return undefined;
  if (!SECONDS.test(value)) throw new ReportError(`time=${JSON.stringify(value)} in ${label(element)} is not a number of seconds`);
  return Number(value);
};

// One outcome per <testcase>: an <error> or <failure> child, else <skipped>, else passed.
const outcome = (testcase) => {
  const has = (name) => testcase.children.some((child) => child.name === name);
  if (has('error')) return 'errors';
  if (has('failure')) return 'failures';
  return has('skipped') ? 'skipped' : 'passed';
};

// The counts and the test cases have to match. jest-junit 17 writes three kinds of test cases that its counts
// leave out, and only these are accepted:
// - it.todo: a test case without a result and with time="0". It looks like a passed test, so only the number
//   of extra passed test cases can be checked. They are listed as todo, not as passed.
// - an error outside the tests, for example in an afterAll hook: one test case with a <failure> and the name
//   in HOOK_FAILURE. It is counted as failed.
// - a test file that could not run (reportTestSuiteErrors): tests="0" errors="1", an <error> test case and a
//   <failure> copy of the same error, both with the class name in NOT_RUN. It is counted as one failed test.
const HOOK_FAILURE = "Test execution failure: could be caused by test hooks like 'afterAll'.";
const NOT_RUN = 'Test suite failed to run';

const readSuite = (suite) => {
  if (!suite.attributes.name) throw new ReportError(`${label(suite)} has no name`);
  const nested = suite.children.find((child) => child.name === 'testsuite');
  if (nested) throw new ReportError(`${label(nested)} is inside ${label(suite)}: nested test suites are not supported`);
  const [tests, failures, errors, skipped] = ['tests', 'failures', 'errors', 'skipped'].map((key) => count(suite, key));

  const found = { passed: [], failures: [], errors: [], skipped: [] };
  for (const testcase of suite.children.filter((child) => child.name === 'testcase')) found[outcome(testcase)].push(testcase);
  const notRun = tests === 0 && errors === 1 && found.errors.length === 1 && found.errors[0].attributes.classname === NOT_RUN;
  const extra = found.failures.filter((testcase) =>
    notRun ? testcase.attributes.classname === NOT_RUN : testcase.attributes.name === HOOK_FAILURE,
  );
  if (extra.length > 1) {
    throw new ReportError(`${label(suite)} has ${extra.length} test cases for an error outside the tests, jest-junit writes one at most`);
  }

  const passed = tests - failures - skipped - (notRun ? 0 : errors);
  if (passed < 0) {
    throw new ReportError(`${label(suite)} has ${failures} failures, ${errors} errors and ${skipped} skipped, more than its ${tests} tests`);
  }
  const counted = { failures, errors, skipped };
  const cases = { failures: found.failures.length - extra.length, errors: found.errors.length, skipped: found.skipped.length };
  for (const [key, expected] of Object.entries(counted)) {
    if (cases[key] !== expected) throw new ReportError(`${label(suite)} counts ${expected} ${key} but has ${cases[key]} such test cases`);
  }
  const todo = found.passed.length - passed;
  if (todo < 0) throw new ReportError(`${label(suite)} counts ${passed} passed but has only ${found.passed.length} such test cases`);
  const untimed = found.passed.filter((testcase) => testcase.attributes.time === '0').length;
  if (todo > untimed) {
    throw new ReportError(`${label(suite)} has ${todo} passed test cases more than it counts, but only ${untimed} with time="0" (it.todo)`);
  }

  const notes = [];
  if (notRun) notes.push('the file could not run');
  else if (extra.length > 0) notes.push('1 failure outside the tests (for example in an afterAll hook)');
  if (todo > 0) notes.push(`${todo} it.todo, not counted`);
  const failed = failures + errors + (notRun ? 0 : extra.length);
  return { name: suite.attributes.name, tests: passed + failed + skipped, passed, failed, skipped, notes, time: seconds(suite) ?? 0 };
};

// Parses and checks a JUnit report. Throws a ReportError that says what is wrong.
export function readJunitReport(xml) {
  const root = parseXml(xml);
  if (root.name !== 'testsuites' && root.name !== 'testsuite') {
    throw new ReportError(`The root element is <${root.name}>, not <testsuites> or <testsuite>`);
  }
  const elements = root.name === 'testsuite' ? [root] : root.children.filter((child) => child.name === 'testsuite');
  if (elements.length === 0) throw new ReportError(`${label(root)} has no <testsuite>`);
  const stray = root.name === 'testsuites' && root.children.find((child) => child.name === 'testcase');
  if (stray) throw new ReportError(`${label(stray)} is outside a <testsuite>, which is not supported`);
  const suites = elements.map(readSuite).sort((a, b) => (a.name < b.name ? -1 : 1));

  if (root.name === 'testsuites') {
    // Compared with the counts in the report, not with the test cases that jest-junit leaves out of them.
    for (const key of ['tests', 'failures', 'errors', 'skipped']) {
      const sum = elements.reduce((total, suite) => total + count(suite, key), 0);
      if (root.attributes[key] !== undefined && count(root, key) !== sum) {
        throw new ReportError(`${key}="${root.attributes[key]}" in ${label(root)} is not the sum of its test suites (${sum})`);
      }
    }
  }
  return {
    title: root.attributes.name || 'Tests',
    // The files run in parallel, so the whole run is shorter than the sum of their times.
    time: (root.name === 'testsuites' ? seconds(root) : undefined) ?? suites.reduce((total, suite) => total + suite.time, 0),
    suites,
  };
}

export function renderSummary(report, env = {}) {
  const { HEAD_SHA, GITHUB_SHA, GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT } = env;
  const sum = (key) => report.suites.reduce((total, suite) => total + suite[key], 0);
  const row = (name, value) =>
    `| ${name} | ${value('tests')} | ${value('passed')} | ${value('failed')} | ${value('skipped')} | ${value('time').toFixed(1)} s |`;

  const lines = [`### ${report.title}`, ''];
  if (GITHUB_RUN_ID) {
    const commit = HEAD_SHA ? `Commit \`${HEAD_SHA}\`, tested as merge commit \`${GITHUB_SHA}\`` : `Commit \`${GITHUB_SHA}\``;
    const run = `[CI run ${GITHUB_RUN_ID}](${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID})`;
    lines.push(`${commit}, ${run}, attempt ${GITHUB_RUN_ATTEMPT}`, '');
  }
  lines.push('| File | Tests | Passed | Failed | Skipped | Time |', '| --- | --- | --- | --- | --- | --- |');
  lines.push(row(`**All ${report.suites.length} files**`, (key) => (key === 'time' ? report.time : sum(key))));
  for (const suite of report.suites) lines.push(row(`\`${suite.name}\``, (key) => suite[key]));
  const notes = report.suites.filter((suite) => suite.notes.length > 0);
  if (notes.length > 0) {
    lines.push('', 'Notes:');
    for (const suite of notes) lines.push(`- \`${suite.name}\`: ${suite.notes.join(', ')}`);
  }
  return `${lines.join('\n')}\n`;
}

// Workflow commands end at a line break, so it is encoded.
const annotation = (title, message) =>
  `::error title=${title}::${message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')}`;

// Writes the Markdown to stdout and the CI annotation to stderr. Returns the exit code.
export function main(file, env, out = console.log, err = console.error) {
  const xml = file && existsSync(file) ? readFileSync(file, 'utf8') : undefined;
  if (!xml?.trim()) {
    const problem = xml === undefined ? 'was not created' : 'is empty';
    out(`### Test report missing\n\n\`${file}\` ${problem}.\n`);
    err(annotation('Test report missing', `${file} ${problem}.`));
    return 1;
  }
  let report;
  try {
    report = readJunitReport(xml);
  } catch (error) {
    if (!(error instanceof ReportError)) throw error;
    out(`### Test report invalid\n\n\`${file}\` is not a valid JUnit report: ${error.message}.\n`);
    err(annotation('Test report invalid', `${file}: ${error.message}.`));
    return 1;
  }
  if (env.REPORT_TITLE) report.title = env.REPORT_TITLE;
  out(renderSummary(report, env));
  const passed = report.suites.reduce((total, suite) => total + suite.passed, 0);
  if (passed === 0) {
    const skipped = report.suites.reduce((total, suite) => total + suite.skipped, 0);
    err(annotation(report.title, `No test passed, ${skipped} were skipped.`));
    return 1;
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv[2], process.env);
}
