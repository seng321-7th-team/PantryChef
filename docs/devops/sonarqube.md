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

Proposal: the built-in gate `Sonar way`. To be agreed with QA (S4-22). It checks only new code:

| Condition on new code | Limit |
|---|---|
| Reliability, security and maintainability rating | A |
| Security hotspots reviewed | 100% |
| Coverage | at least 80% |
| Duplicated lines | at most 3% |

A failed gate is reported and not hidden. It does not block a merge by itself.

## 5. Baseline

First analysis, 14 December 2026, `develop` at `404e4b4d16b43664269910290f92cac042038845`. It was the automatic analysis of the whole repository, without coverage.

| Measure | Value |
|---|---|
| Issues | 53: 11 bugs, 12 vulnerabilities, 30 code smells |
| Severity | 3 blocker, 10 critical, 39 major, 1 minor |
| Security hotspots | 0 |
| Ratings | Reliability D, security E, maintainability A |
| Technical debt (code smells) | 3 h 15 min, ratio 0.0% |
| Effort for all issues | 10 h 45 min |
| Duplicated lines | 1.3% |
| Coverage | Not measured |

| Area | Issues | Owner |
|---|---|---|
| Frontend code | 30 | S4-40 (Tuğçe) |
| Backend code and tests | 12 | S4-20 (Ayşe) |
| CI workflow, Dockerfiles | 10 | Emre |
| `api/openapi.yaml` | 1 | S4-20 (Ayşe) |

The three blockers are two throwaway passwords of the CI test database and the word "Token" in the API contract. They look like false positives. They are still open, and the decision on each one follows in the triage (S4-20 and S4-33).

The final report (S4-33) has to compare the same scope. For this, the first analysis of `develop` with the settings above is added here as the baseline with coverage, after this change is merged.
