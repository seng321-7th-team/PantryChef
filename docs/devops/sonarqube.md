# SonarQube Analysis

**Sprint:** Sprint 4 (Final)
**Task:** S4-30 ([Issue #271](https://github.com/seng321-7th-team/PantryChef/issues/271))
**Owner:** Emre Boz (DevOps and CI/CD)
**Reviewer:** Beyzanur Alpay

Results: [PantryChef on SonarQube Cloud](https://sonarcloud.io/project/overview?id=seng321-7th-team_PantryChef) (public, no account needed)

## 1. Decision

We use SonarQube Cloud (formerly SonarCloud) and not a local SonarQube container.

| | SonarQube Cloud | Local container |
|---|---|---|
| Access | Public link for the team and the jury | Only on one laptop |
| Pull requests | Result on every pull request | Not in the free Community Build |
| Cost | Free for public repositories | Free |
| Version | Updated by Sonar, so rules can change between two analyses | Fixed |

The organization is on the Team trial until 28 December 2026, after the final analysis (S4-33). No payment details were added. After that it moves to the free plan, which still analyzes `develop` and the pull requests into it.

## 2. How it runs

The `SonarQube analysis` job in [`ci.yml`](../../.github/workflows/ci.yml) runs on every pull request and on every push to `develop` and `main`:

1. It waits for the backend and frontend test jobs and downloads their coverage (`lcov.info`).
2. It signs in with the identity token of the GitHub Actions run. SonarQube Cloud answers with a token that is valid for 30 minutes, so no token is stored in GitHub or in the repository.
3. It runs the scanner with [`sonar-project.properties`](../../sonar-project.properties).

The job is not a required check. Pull requests from forks are skipped, because they cannot get the identity token. Automatic analysis is turned off in SonarQube Cloud, since it cannot read our coverage.

`main` is set up as a long-lived branch in SonarQube Cloud, so the release commit gets its own full analysis and quality gate. Findings that were fixed on `develop` before are not listed there.

To repeat an analysis, use **Re-run jobs** on the CI run of that commit.

## 3. Scope

| Part | Files |
|---|---|
| Source code | `backend/src`, `frontend/src` |
| Contract and infrastructure | `api/`, both Dockerfiles, `docker-compose.yml`, `.github/workflows` |
| Test code | `*.spec.ts`, `*.test.ts(x)`, `backend/test`, `frontend/src/test`. Checked for issues, not counted for size, duplication or coverage |
| Not analyzed | Documents, diagrams and configuration files of the build tools |

Coverage is the same as in the CI jobs. The backend number combines unit and PostgreSQL integration tests. SonarQube counts lines and branches together, so its percentage differs from the line coverage in the CI summary.

## 4. Quality gate

The built-in gate `Sonar way`, agreed by QA and DevOps on [#271](https://github.com/seng321-7th-team/PantryChef/issues/271#issuecomment-7875011948) on 19 Dec 2026 (S4-22). It checks only new code:

| Condition on new code | Limit |
|---|---|
| Reliability, security and maintainability rating | A |
| Security hotspots reviewed | 100% |
| Coverage | at least 80% |
| Duplicated lines | at most 3% |

How it is used:

- On pull requests the gate is advisory. A failed gate is reported and not hidden, but it does not block a merge by itself.
- The release candidate (S4-26) needs a passed gate. A failed condition is accepted only with a written exception that QA has reviewed, recorded in the final debt report (S4-33).
- An exception cannot accept a critical security finding, a data integrity failure or a failed mandatory Final test. These block the release.
- The 50% backend unit-only line coverage stays a separate required CI check (`test:unit:cov`). Sonar's overall and new-code coverage are other numbers and do not replace it.

The agreement is about the rules. It does not approve the release candidate or the final release.

## 5. Baseline

First analysis of `develop` with the settings above, 16 December 2026, commit `40b2a50ab831ac73bc40e987079de531555af217` ([CI run 49780557533](https://github.com/seng321-7th-team/PantryChef/actions/runs/49780557533)). The final report (S4-33) is compared with these numbers. SonarQube Cloud no longer keeps this analysis, so its values are saved in [`sonar-baseline.json`](../../.github/scripts/sonar-baseline.json).

| Measure | Value |
|---|---|
| Issues | 51: 10 bugs, 11 vulnerabilities, 30 code smells |
| Severity | 3 blocker, 9 critical, 38 major, 1 minor |
| Security hotspots | 0 |
| Ratings | Reliability D, security E, maintainability A |
| Technical debt (code smells) | 3 h 15 min, ratio 0.0% |
| Effort for all issues | 10 h 5 min |
| Duplicated lines | 0.6% |
| Coverage, all | 94.6% (lines 97.5%) |
| Coverage, backend | 94.4% (lines 97.6%), unit and integration tests together |
| Coverage, frontend | 94.7% (lines 97.4%) |

| Area | Issues | Owner |
|---|---|---|
| Frontend code | 30 | S4-40 (Tuğçe) |
| Backend code and tests | 10 | S4-20 (Ayşe) |
| CI workflow, Dockerfiles | 10 | Emre |
| `api/openapi.yaml` | 1 | S4-20 (Ayşe) |

The three blockers are two throwaway passwords of the CI test database and the word "Token" in the API contract. The CI database has no password since [#316](https://github.com/seng321-7th-team/PantryChef/pull/316), and the finding in the contract is marked as a false positive (S4-20).

The automatic analysis of 14 December (`404e4b4`, 53 issues) looked at the whole repository without coverage, so it is not used for the comparison.

The S4-20 decisions on the backend and API findings are in the [backend debt register](../architecture/backend-debt-register.md). The S4-40 decisions on the frontend findings are in the [frontend debt register](../architecture/frontend-debt-register.md).
