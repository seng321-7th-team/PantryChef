// The finding list of sonar-report.mjs, without network access, so it can be tested (S4-33, #274).
export const PROJECT = 'seng321-7th-team_PantryChef';
const DECISIONS = { FIXED: 'Fixed', ACCEPTED: 'Accepted', FALSE_POSITIVE: 'False positive' };

export function owner(file) {
  if (file.startsWith('frontend/src/')) return 'Tuğçe (S4-40)';
  if (file.startsWith('backend/src/') || file.startsWith('backend/test/') || file.startsWith('api/'))
    return 'Ayşe (S4-20)';
  return 'Emre (S4-30)';
}

// Same order on every computer, so two exports of one analysis are identical
function compare(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function listFindings(rawIssues, baselineTime) {
  const findings = rawIssues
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
    });
  return findings.sort(
    (a, b) =>
      compare(a.decision, b.decision) ||
      compare(a.file, b.file) ||
      (a.line ?? 0) - (b.line ?? 0) ||
      compare(a.key, b.key),
  );
}

// What is left to see on two branches with the same files: everything that is not fixed. The keys differ per branch,
// so the place counts. Returns the findings that only one of the two lists has.
export function differentFindings(findings, others) {
  const left = (list) =>
    new Set(
      list
        .filter((finding) => finding.decision !== 'Fixed')
        .map(({ decision, rule, file, line }) => `${decision}: ${rule} ${file}:${line ?? '-'}`),
    );
  const [first, second] = [left(findings), left(others)];
  return [...first].filter((entry) => !second.has(entry)).concat([...second].filter((entry) => !first.has(entry)));
}

// The list has to match the counts that SonarQube Cloud measured. Returns what is wrong, or undefined.
export function countProblem(findings, measures) {
  const measured = (field) =>
    ['bugs', 'vulnerabilities', 'code_smells'].reduce(
      (sum, key) => sum + Number(measures.find((entry) => entry.key === key)[field]),
      0,
    );
  const inBaseline = findings.filter((finding) => finding.inBaseline).length;
  if (inBaseline !== measured('baseline'))
    return `${inBaseline} baseline issues in the list, ${measured('baseline')} measured.`;
  const open = findings.filter((finding) => finding.decision === 'Open').length;
  if (open !== measured('value')) return `${open} open issues in the list, ${measured('value')} measured.`;
  return undefined;
}
