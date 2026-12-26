# Backend debt register – S4-20

| Field | Value |
|---|---|
| Task | S4-20 Backend Debt Remediation & Review ([#292](https://github.com/seng321-7th-team/PantryChef/issues/292)) |
| Owner | Ayşe Dural |
| Reviewer | Emre Boz |
| Date | 2026-12-17 |
| Status | Done (merged in #312 and #320) |
| Related | [#308](https://github.com/seng321-7th-team/PantryChef/pull/308) Sonar baseline · [#312](https://github.com/seng321-7th-team/PantryChef/pull/312) PR-1 of S4-20 · PR-2 of S4-20 (the change that adds this register) |

## 1. Scope and baseline

S4-20 covers the SonarQube Cloud findings of the backend: `backend/src`, `backend/test` and the API
contract `api/openapi.yaml`. The analysis, the scope and the owners of the other areas are described in
[`sonarqube.md`](../devops/sonarqube.md), section 5.

- **Baseline:** the first CI analysis of `develop` with coverage, commit `40b2a50`, recorded in #308.
- **Earlier analysis:** `404e4b4` (14 December 2026) is not used for the comparison. It was an
  automatic analysis without coverage. Between `404e4b4` and `40b2a50` two findings in `backend/test`
  closed without a code change: `sonar-project.properties` started to treat `backend/test` as test code.
  The difference is a scope classification, not a fix.
- **In scope (11 findings):** 10 in `backend/src` and 1 in `api/openapi.yaml`. Section 2 lists them.
- **Out of scope (40 findings):** frontend, CI workflow and Dockerfiles. They are not fixed here; section 5
  names their owners.

## 2. Findings (11)

Keys link to SonarQube Cloud. File and line are those of the baseline analysis (`40b2a50`). Statuses on
`develop` are from the analysis of `41e4205` (17 December 2026), the merge commit of #312.

| # | Sonar key | Rule | File:line (baseline) | Severity | Decision | Handled in | How it closes |
|---|---|---|---|---|---|---|---|
| 1 | [`AaJ2Q6rhChpEuRTYu0Bx`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6rhChpEuRTYu0Bx&open=AaJ2Q6rhChpEuRTYu0Bx) | `typescript:S2871` | `backend/src/catalog/catalog.service.ts:24` | Critical (bug) | Fix | #312 | Fixed in #312; Closed (Fixed) on `develop` |
| 2 | [`AaJ2Q6rdChpEuRTYu0Bw`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6rdChpEuRTYu0Bw&open=AaJ2Q6rdChpEuRTYu0Bw) | `typescript:S2871` | `backend/src/catalog/ingredients/ingredients.service.ts:105` | Critical (bug) | Fix | #312 | Fixed in #312; Closed (Fixed) on `develop` |
| 3 | [`AaJ2Q6r7ChpEuRTYu0B0`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6r7ChpEuRTYu0B0&open=AaJ2Q6r7ChpEuRTYu0B0) | `typescript:S2871` | `backend/src/database/migrator.ts:75` | Critical (bug) | Fix | #312 | Fixed in #312; Closed (Fixed) on `develop` |
| 4 | [`AaJ2Q6rjChpEuRTYu0By`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6rjChpEuRTYu0By&open=AaJ2Q6rjChpEuRTYu0By) | `typescript:S2871` | `backend/src/inventory/reservations.service.ts:242` | Critical (bug) | Fix | #312 | Fixed in #312; Closed (Fixed) on `develop` |
| 5 | [`AaJ2Q6rjChpEuRTYu0Bz`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6rjChpEuRTYu0Bz&open=AaJ2Q6rjChpEuRTYu0Bz) | `typescript:S2871` | `backend/src/inventory/reservations.service.ts:270` | Critical (bug) | Fix | #312 | Fixed in #312; Closed (Fixed) on `develop` |
| 6 | [`AaJ2Q6sAChpEuRTYu0B2`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6sAChpEuRTYu0B2&open=AaJ2Q6sAChpEuRTYu0B2) | `typescript:S2871` | `backend/src/orders/idempotency/request-hash.ts:43` | Critical (bug) | Fix | #312 | Fixed in #312; Closed (Fixed) on `develop` |
| 7 | [`AaJ2Q6sFChpEuRTYu0B3`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6sFChpEuRTYu0B3&open=AaJ2Q6sFChpEuRTYu0B3) | `typescript:S2871` | `backend/src/orders/orders.service.ts:214` | Critical (bug) | Fix | #312 | Fixed in #312; Closed (Fixed) on `develop` |
| 8 | [`AaJ2Q6sFChpEuRTYu0B4`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6sFChpEuRTYu0B4&open=AaJ2Q6sFChpEuRTYu0B4) | `typescript:S2871` | `backend/src/orders/orders.service.ts:234` | Critical (bug) | Fix | #312 | Fixed in #312; Closed (Fixed) on `develop` |
| 9 | [`AaJ2Q6sIChpEuRTYu0B5`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6sIChpEuRTYu0B5&open=AaJ2Q6sIChpEuRTYu0B5) | `typescript:S2871` | `backend/src/users/users.service.ts:46` | Critical (bug) | Fix | PR-2 | Closes with this PR (open on `develop`, now line 58 after #306) |
| 10 | [`AaJ2Q6r-ChpEuRTYu0B1`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6r-ChpEuRTYu0B1&open=AaJ2Q6r-ChpEuRTYu0B1) | `typescript:S8786` | `backend/src/auth/password-hash.ts:67` | Major (code smell) | Fix | #312 | Fixed in #312; Closed (Fixed) on `develop` |
| 11 | [`AaJ2Q6shChpEuRTYu0B9`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6shChpEuRTYu0B9&open=AaJ2Q6shChpEuRTYu0B9) | `yaml:S6418` | `api/openapi.yaml:221` (line 233 since contract 0.5.0) | Blocker (vulnerability) | False positive | PR-2 (rationale) | Marked false positive after merge |

## 3. Decisions and rationale

### S2871: sort by code unit (findings 1–9)

`Array.prototype.sort()` without a comparator sorts strings by UTF-16 code unit, and that is the order
these call sites need. The fix writes that order out with one shared comparator,
[`compareCodeUnits`](../../backend/src/common/sort/compare-code-units.ts), so the behaviour stays the same.

`localeCompare` is not used. Locale-aware collation orders `_`, digits and upper and lower case
differently, and it depends on the locale. The canonical JSON behind the idempotency request hash
([`request-hash.ts`](../../backend/src/orders/idempotency/request-hash.ts)) must not depend on the
locale: a replay of a stored `Idempotency-Key` must produce the same hash. The same holds for the order
of permission lists. A unit test in
[`users.service.spec.ts`](../../backend/src/users/users.service.spec.ts) pins the permission order with
two values that code-unit order and `localeCompare` sort differently.

### S8786: base64 padding without a regex (finding 10)

[`password-hash.ts`](../../backend/src/auth/password-hash.ts) cuts the trailing `=` padding with a loop
instead of a regular expression. The output is still standard base64, not base64url. Stored password
hashes pinned before the change (in
[`password-hash.spec.ts`](../../backend/src/auth/password-hash.spec.ts)) still verify, so existing
passwords keep working.

### R3: "Token" in the API contract (finding 11), false positive

The flagged text is documentation of the API contract: the example `accessToken` value of the
`POST /auth/login` response in [`api/openapi.yaml`](../../api/openapi.yaml). It is not a credential and
holds no secret. The contract does not change (0.5.0). After this change is merged, a person with the
permission marks the finding as a false positive in SonarQube Cloud.

### R5: `clock_timestamp()` and `audit_logs.occurred_at`, no change

A status change reads one `clock_timestamp()` value after the order lock and writes it to every time of
the change (`orders`, `order_status_history`, `reservations`, `stock_movements`), so the history follows
the order in which requests take the lock. The audit `occurred_at` stays the transaction's `now()`. This
is documented in [`database-schema.md`](database-schema.md), section 7 ("Change the status of an
order"), and in `OrdersRepository.readStatusChangeTime`
([`orders.repository.ts`](../../backend/src/orders/orders.repository.ts)). Changing it would change the
order and the meaning of the records.

### R6: two queries for `GET /auth/me` (after #306), accepted exception

Since #306 the account is read from the database on every request
([`AccountAccessService`](../../backend/src/auth/account-access.service.ts), called by
[`JwtAuthGuard`](../../backend/src/auth/jwt-auth.guard.ts)). `GET /auth/me` then reads the profile
([`AuthService.currentUser`](../../backend/src/auth/auth.service.ts)), so it runs two queries. This is a
deliberate cost: a deactivation or a permission change applies from the next request. If the S4-25 k6
measurement shows a problem, this is looked at again.

### R7: follow-up candidates of #311, accepted exceptions

The four candidates in [`idempotency-cleanup-module.md`](idempotency-cleanup-module.md), section 5, stay
as they are for the Final scope. The facts come from that record and from
[`idempotency-cleanup.service.ts`](../../backend/src/orders/idempotency/idempotency-cleanup.service.ts).

| Candidate | Decision | Rationale |
|---|---|---|
| Batch deletes | Accepted exception | Rated low likelihood at MVP volumes; `ix_idempotency_records_created_at` exists, runs are hourly so a run normally covers about one hour of keys, and an overlapping run is skipped. Statement time on a large backlog: not measured. |
| Observability | Accepted exception | Every run logs the number of deleted records or the error code; a failed run is retried by the next run and never stops the API. No metric or health signal; how often a run fails: not measured. |
| Advisory lock for several replicas | Accepted exception | ADR-002 runs the API as one process; the `DELETE` is idempotent, so a second run deletes nothing more and only repeats the work. |
| Fixed timings (24 hours, 1 hour) | Accepted exception | The 24-hour age matches the contract and ADR-005 (at least 24 hours); a key kept up to about one hour longer is allowed; a regression test pins the boundary. Changing them needs a code change. |

## 4. Baseline and final

- Baseline: `40b2a50` (#308). The earlier analysis `404e4b4` is not compared; the two findings that
  closed between them closed by scope classification (section 1).
- Results of S4-20: section 2, per finding. They do not depend on later changes to `develop`.

Project-wide values at baseline and at the merge commit of this PR are recorded in the closing comment of #292.

## 5. Out of scope

These findings are not fixed in S4-20. The owner is the owner per sonarqube.md §5.

| Area | Findings | Owner per sonarqube.md §5 |
|---|---|---|
| `frontend/` | 30 | S4-40 (Tuğçe) |
| `.github/workflows` | 7, including the blockers `ci.yml:112` ([`AaJ2Q6sjChpEuRTYu0CD`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6sjChpEuRTYu0CD&open=AaJ2Q6sjChpEuRTYu0CD)) and `ci.yml:114` ([`AaJ2Q6sjChpEuRTYu0CE`](https://sonarcloud.io/project/issues?id=seng321-7th-team_PantryChef&branch=develop&issues=AaJ2Q6sjChpEuRTYu0CE&open=AaJ2Q6sjChpEuRTYu0CE)), and `ci.yml:102` | CI/Docker (Emre; [#316](https://github.com/seng321-7th-team/PantryChef/pull/316) merged; Sonar on `develop` (analysis of `8935cdc`, 2026-12-20): both blockers closed as fixed, 0 open findings in `.github/workflows` and the Dockerfiles) |
| Dockerfiles | 3 | CI/Docker (Emre; [#316](https://github.com/seng321-7th-team/PantryChef/pull/316) merged; Sonar on `develop` (analysis of `8935cdc`, 2026-12-20): both blockers closed as fixed, 0 open findings in `.github/workflows` and the Dockerfiles) |
| `backend/src/auth/dto/login-request.dto.ts` | `LoginRequestDto` checks `username` and `password` with class-validator `@Length`, which does not count U+FE0E and U+FE0F, while the contract's `minLength` and `maxLength` count code points. Only input that contains these two characters is judged differently | Backend (S4-18 follow-up, not a Sonar finding); accepted exception, source: S4-18 follow-up 2 ([#323](https://github.com/seng321-7th-team/PantryChef/pull/323)) |

The security rating was E because of the two CI blockers. #316 fixed them, and on `develop` the rating is A now (analysis of `b7dfa33`, 2026-12-20: 0 vulnerabilities, 0 blockers). S4-20 did not change it.

## Change history

| Version | Date | Author | Change |
|---|---|---|---|
| 1.0 | 2026-12-17 | Ayşe Dural | First version: the 11 S4-20 findings, their decisions and rationale, and the owners of the out-of-scope findings (#292) |
| 1.1 | 2026-12-21 | Ayşe Dural | Status and LoginRequestDto row (#291) |
