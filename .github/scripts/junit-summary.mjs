// Prints a JUnit report as Markdown: node junit-summary.mjs <report.xml>
// Used in ci.yml for the job summary and for the readable copy in the artifact (S4-32).
// Exits with 1 when no test passed, because a run in which every test is skipped has no failures either.
import { readFileSync } from 'node:fs';

const xml = readFileSync(process.argv[2], 'utf8');
const attributes = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]));

const report = attributes(xml.match(/<testsuites\b[^>]*>/)?.[0] ?? '');
const title = report.name || 'Tests';
const suites = [...xml.matchAll(/<testsuite\s[^>]*>/g)]
  .map(([tag]) => attributes(tag))
  .map((suite) => {
    const [tests, failures, errors, skipped, time] = ['tests', 'failures', 'errors', 'skipped', 'time'].map((key) => Number(suite[key] ?? 0));
    const failed = failures + errors;
    return { name: suite.name, tests, passed: tests - failed - skipped, failed, skipped, time };
  })
  .sort((a, b) => (a.name < b.name ? -1 : 1));

const sum = (key) => suites.reduce((total, suite) => total + suite[key], 0);
const row = (name, value) =>
  `| ${name} | ${value('tests')} | ${value('passed')} | ${value('failed')} | ${value('skipped')} | ${value('time').toFixed(1)} s |`;

const { GITHUB_SHA, GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = process.env;
console.log(`### ${title}\n`);
if (GITHUB_RUN_ID) {
  console.log(`Commit \`${GITHUB_SHA}\`, [CI run ${GITHUB_RUN_ID}](${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID})\n`);
}
console.log('| File | Tests | Passed | Failed | Skipped | Time |\n| --- | --- | --- | --- | --- | --- |');
// The files run in parallel, so the whole run is shorter than the sum of their times.
console.log(row(`**All ${suites.length} files**`, (key) => (key === 'time' ? Number(report.time ?? sum('time')) : sum(key))));
for (const suite of suites) {
  console.log(row(`\`${suite.name}\``, (key) => suite[key]));
}
console.log('');

if (sum('passed') === 0) {
  console.error(`::error title=${title}::No test passed, ${sum('skipped')} were skipped.`);
  process.exitCode = 1;
}
