// Exports one SonarQube Cloud analysis for the final report (S4-33, #274):
//   node sonar-report.mjs <commit> [branch=develop] [output folder=sonar-report]
// Writes sonar-<commit>.json (the data) and sonar-<commit>.html (the same data to read or print as PDF).
// The project is public, so no token is needed. SonarQube Cloud only shows the issues of the latest analysis
// of a branch, so the script stops when that analysis belongs to another commit. Run it soon after the CI run.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PROJECT = 'seng321-7th-team_PantryChef';
// First develop analysis with coverage, see docs/devops/sonarqube.md section 5
const BASELINE = '40b2a50ab831ac73bc40e987079de531555af217';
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
const DECISIONS = { FIXED: 'Fixed', ACCEPTED: 'Accepted', FALSE_POSITIVE: 'False positive' };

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

async function latestAnalysis() {
  const { analyses } = await api('project_analyses/search', { project: PROJECT, branch, ps: 1 });
  if (analyses[0]?.revision !== commit)
    stop(`The latest analysis of ${branch} is for ${analyses[0]?.revision ?? 'no commit'}, not for ${commit}.`);
  return { key: analyses[0].key, date: analyses[0].date, branch, revision: commit };
}

async function allIssues() {
  const issues = [];
  for (let page = 1; ; page += 1) {
    const result = await api('issues/search', { componentKeys: PROJECT, branch, ps: 500, p: page });
    issues.push(...result.issues);
    if (issues.length >= result.paging.total) return issues;
    if (result.issues.length === 0) stop('SonarQube Cloud returned fewer issues than it counted.');
  }
}

function owner(file) {
  if (file.startsWith('frontend/src/')) return 'Tuğçe (S4-40)';
  if (file.startsWith('backend/src/') || file.startsWith('backend/test/') || file.startsWith('api/'))
    return 'Ayşe (S4-20)';
  return 'Emre (S4-30)';
}

const analysis = await latestAnalysis();
const metricKeys = Object.keys(METRICS).join(',');
const [{ component }, { projectStatus }, { measures: history }, { analyses }, rawIssues] = await Promise.all([
  api('measures/component', { component: PROJECT, branch, metricKeys }),
  api('qualitygates/project_status', { projectKey: PROJECT, branch }),
  api('measures/search_history', { component: PROJECT, branch: 'develop', metrics: metricKeys, ps: 1000 }),
  api('project_analyses/search', { project: PROJECT, branch: 'develop', ps: 500 }),
  allIssues(),
]);
const baseline = analyses.find((entry) => entry.revision === BASELINE);
if (!baseline) stop('The baseline analysis is no longer in SonarQube Cloud.');

const measures = Object.entries(METRICS).map(([key, name]) => ({
  key,
  name,
  baseline: history.find((entry) => entry.metric === key)?.history.find((h) => h.date === baseline.date)?.value,
  value: component.measures.find((entry) => entry.metric === key)?.value,
}));

const baselineTime = Date.parse(baseline.date);
const issues = rawIssues
  // Closed by the baseline analysis itself, so never part of the baseline
  .filter((issue) => !issue.closeDate || Date.parse(issue.closeDate) > baselineTime)
  .map((issue) => {
    const file = issue.component.slice(PROJECT.length + 1);
    return {
      key: issue.key,
      rule: issue.rule,
      type: issue.type,
      severity: issue.severity,
      file,
      line: issue.line,
      message: issue.message,
      effort: issue.effort,
      inBaseline: Date.parse(issue.creationDate) <= baselineTime,
      decision: DECISIONS[issue.issueStatus] ?? 'Open',
      owner: owner(file),
    };
  })
  .sort((a, b) => a.decision.localeCompare(b.decision) || a.file.localeCompare(b.file) || a.line - b.line);

const count = (test) => issues.filter(test).length;
const summary = ['Fixed', 'Accepted', 'False positive', 'Open'].map((decision) => ({
  decision,
  fromBaseline: count((issue) => issue.decision === decision && issue.inBaseline),
  newer: count((issue) => issue.decision === decision && !issue.inBaseline),
}));

// The issue list has to match the counts that SonarQube Cloud measured
const measured = (field) =>
  ['bugs', 'vulnerabilities', 'code_smells'].reduce(
    (sum, key) => sum + Number(measures.find((entry) => entry.key === key)[field]),
    0,
  );
if (count((issue) => issue.inBaseline) !== measured('baseline'))
  stop(`${count((issue) => issue.inBaseline)} baseline issues in the list, ${measured('baseline')} measured.`);
if (count((issue) => issue.decision === 'Open') !== measured('value'))
  stop(`${count((issue) => issue.decision === 'Open')} open issues in the list, ${measured('value')} measured.`);

const report = {
  project: PROJECT,
  exportedAt: new Date().toISOString(),
  analysis,
  baseline: { key: baseline.key, date: baseline.date, revision: BASELINE },
  qualityGate: { status: projectStatus.status, conditions: projectStatus.conditions },
  measures,
  summary,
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
    ['Baseline', `${BASELINE} (develop)`, baseline.key, minutes(baseline.date)],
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
