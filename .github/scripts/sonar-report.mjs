// Exports one SonarQube Cloud analysis for the final report (S4-33, #274):
//   node sonar-report.mjs <commit> [branch=develop] [output folder=sonar-report]
// Writes sonar-<commit>.json (the data) and sonar-<commit>.html (the same data to read or print as PDF).
// The project is public, so no token is needed. SonarQube Cloud only shows the issues of the latest analysis
// of a branch, so the script stops when that analysis belongs to another commit. Run it soon after the CI run.
// Only develop still knows the findings that are fixed. For another branch, like main after the release, the gate and
// the measures come from that branch and the list from develop, which must have the same files and findings.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { countProblem, differentFindings, listFindings, PROJECT } from './sonar-findings.mjs';

// First develop analysis with coverage, see docs/devops/sonarqube.md section 5. SonarQube Cloud deletes older
// analyses of a branch, this one too, so its values are kept in a file.
const { measures: baselineMeasures, ...baseline } = JSON.parse(
  readFileSync(new URL('./sonar-baseline.json', import.meta.url), 'utf8'),
);
const METRICS = {
  bugs: 'Bugs',
  vulnerabilities: 'Vulnerabilities',
  code_smells: 'Code smells',
  security_hotspots: 'Security hotspots',
  reliability_rating: 'Reliability rating',
  security_rating: 'Security rating',
  sqale_rating: 'Maintainability rating',
  sqale_index: 'Technical debt (min)',
  sqale_debt_ratio: 'Technical debt ratio (%)',
  duplicated_lines_density: 'Duplicated lines (%)',
  coverage: 'Coverage, lines and branches (%)',
  line_coverage: 'Line coverage (%)',
  branch_coverage: 'Branch coverage (%)',
  ncloc: 'Lines of code',
};

const [commit, branch = 'develop', folder = 'sonar-report'] = process.argv.slice(2);
if (!/^[0-9a-f]{40}$/.test(commit ?? '')) stop('Give the full 40-character commit SHA.');

function stop(message) {
  console.error(message);
  process.exit(1);
}

async function api(path, parameters) {
  const response = await fetch(`https://sonarcloud.io/api/${path}?${new URLSearchParams(parameters)}`);
  if (!response.ok) stop(`${path} answered ${response.status}`);
  return response.json();
}

async function latestAnalysis(name) {
  const { analyses } = await api('project_analyses/search', { project: PROJECT, branch: name, ps: 1 });
  if (!analyses[0]) stop(`${name} has no analysis.`);
  return { key: analyses[0].key, date: analyses[0].date, branch: name, revision: analyses[0].revision };
}

async function allIssues(name) {
  const issues = [];
  for (let page = 1; ; page += 1) {
    const result = await api('issues/search', { componentKeys: PROJECT, branch: name, ps: 500, p: page });
    issues.push(...result.issues);
    if (issues.length >= result.paging.total) return issues;
    if (result.issues.length === 0) stop('SonarQube Cloud returned fewer issues than it counted.');
  }
}

const analysis = await latestAnalysis(branch);
if (analysis.revision !== commit)
  stop(`The latest analysis of ${branch} is for ${analysis.revision}, not for ${commit}.`);
const listedFrom = branch === 'develop' ? analysis : await latestAnalysis('develop');
if (branch !== 'develop' && spawnSync('git', ['diff', '--quiet', listedFrom.revision, commit]).status !== 0)
  stop(`develop was analyzed at ${listedFrom.revision}. It has other files than ${commit}, or git fetch is needed.`);

const metricKeys = Object.keys(METRICS).join(',');
const [{ component }, { projectStatus }, rawIssues] = await Promise.all([
  api('measures/component', { component: PROJECT, branch, metricKeys }),
  api('qualitygates/project_status', { projectKey: PROJECT, branch }),
  allIssues('develop'),
]);

const measures = Object.entries(METRICS).map(([key, name]) => ({
  key,
  name,
  baseline: baselineMeasures[key],
  value: component.measures.find((entry) => entry.metric === key)?.value,
}));

const issues = listFindings(rawIssues, Date.parse(baseline.date));
if (branch !== 'develop') {
  const different = differentFindings(issues, listFindings(await allIssues(branch), Date.parse(baseline.date)));
  if (different.length > 0) stop(`develop and ${branch} do not have the same findings:\n${different.join('\n')}`);
}

const count = (test) => issues.filter(test).length;
const summary = ['Fixed', 'Accepted', 'False positive', 'Open'].map((decision) => ({
  decision,
  fromBaseline: count((issue) => issue.decision === decision && issue.inBaseline),
  newer: count((issue) => issue.decision === decision && !issue.inBaseline),
}));

const problem = countProblem(issues, measures);
if (problem) stop(problem);

const report = {
  project: PROJECT,
  exportedAt: new Date().toISOString(),
  analysis,
  baseline,
  qualityGate: { status: projectStatus.status, conditions: projectStatus.conditions },
  measures,
  summary,
  issuesFrom: listedFrom,
  issues,
};

const escape = (value) =>
  String(value ?? '-').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const minutes = (date) => date.slice(0, 16).replace('T', ' ');
const table = (head, rows) =>
  `<table><thead><tr>${head.map((cell) => `<th>${escape(cell)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((row) => `<tr>${row.map((cell) => `<td>${escape(cell)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;
const readable = ({ key, ...entry }, field) =>
  key.endsWith('_rating') ? 'ABCDE'[Number(entry[field]) - 1] : entry[field];

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>PantryChef SonarQube analysis ${commit.slice(0, 7)}</title>
<style>
@page { size: A4; margin: 15mm }
body { font: 10pt Calibri, Arial, sans-serif }
h1 { font-size: 16pt } h2 { font-size: 12pt; margin-top: 6mm }
table { border-collapse: collapse; width: 100% }
th, td { border: 1px solid #999; padding: 1mm 2mm; text-align: left; vertical-align: top; overflow-wrap: anywhere }
th { background: #eee } tr { break-inside: avoid }
.findings table { font-size: 8pt }
.findings td:not(:nth-child(5)), .findings th { white-space: nowrap }
</style></head><body>
<h1>PantryChef SonarQube analysis</h1>
${table(
  ['', 'Commit', 'Analysis', 'Date (UTC)'],
  [
    ['This report', `${commit} (${branch})`, analysis.key, minutes(analysis.date)],
    ['Baseline', `${baseline.revision} (develop)`, baseline.key, minutes(baseline.date)],
  ],
)}
<h2>Quality gate: ${projectStatus.status === 'OK' ? 'passed' : `NOT passed (${escape(projectStatus.status)})`}</h2>
${table(
  ['Condition on new code', 'Result', 'Fails when', 'Status'],
  projectStatus.conditions.map((c) => [
    c.metricKey,
    c.actualValue,
    `${c.comparator === 'GT' ? 'above' : 'below'} ${c.errorThreshold}`,
    c.status,
  ]),
)}
<h2>Measures</h2>
${table(
  ['Measure', 'Baseline', 'This analysis'],
  measures.map((entry) => [entry.name, readable(entry, 'baseline'), readable(entry, 'value')]),
)}
<p>Accepted and false positive findings are not in the issue counts, the ratings and the technical debt.</p>
<h2>Findings by decision</h2>
${table(
  ['Decision', 'From the baseline', 'Found later'],
  summary.map((row) => [row.decision, row.fromBaseline, row.newer]),
)}
<h2>All findings (${issues.length})</h2>
<p>From the analysis ${escape(listedFrom.key)} of ${listedFrom.branch}, commit ${escape(listedFrom.revision)}.${
  branch === 'develop' ? '' : ` It has the same files as this commit. ${escape(branch)} does not list fixed findings.`
}</p>
<div class="findings">${table(
  ['Decision', 'Rule', 'Type', 'Severity', 'File:line', 'In baseline', 'Owner'],
  issues.map((issue) => [
    issue.decision,
    issue.rule,
    issue.type.toLowerCase().replace('_', ' '),
    issue.severity.toLowerCase(),
    `${issue.file}${issue.line ? `:${issue.line}` : ''}`,
    issue.inBaseline ? 'yes' : 'no',
    issue.owner,
  ]),
)}</div>
</body></html>
`;

mkdirSync(folder, { recursive: true });
const name = join(folder, `sonar-${commit.slice(0, 7)}`);
writeFileSync(`${name}.json`, `${JSON.stringify(report, null, 2)}\n`);
writeFileSync(`${name}.html`, html);
console.log(`Quality gate ${projectStatus.status}, ${issues.length} findings`);
console.table(summary);
console.log(`${name}.json\n${name}.html`);
