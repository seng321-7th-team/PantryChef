# PantryChef — Quality Metrics and Verification Criteria

**Task:** S2-19 · **Owner:** Beyzanur Alpay · **Reviewer:** Emre Boz  
**Status:** The Sprint 2 sections document the historical baseline. Current test and coverage results are in the Sprint 3 section.

The NFR identifiers and proposed performance targets follow [PR #51](https://github.com/seng321-7th-team/PantryChef/pull/51). The verification protocol and pass conditions are proposed for peer review.

| Requirement | Measurement and evidence | Pass condition |
|---|---|---|
| NFR-01 Response time | Run the [Sprint 2 QA load-test baseline](#sprint-2-qa-load-test-baseline-d-02) and report GET /orders and GET /inventory separately | Successful requests meet p95 ≤ 2 s per read endpoint, and the shared sample minimum and error budget are met |
| NFR-02 Transaction performance | Run the same [Sprint 2 QA load-test baseline](#sprint-2-qa-load-test-baseline-d-02) for valid POST /orders requests with reservation | Successful requests meet p95 ≤ 3 s, the shared sample minimum and error budget are met, and no inventory invariant is violated |
| NFR-03 Atomic transactions | Compare committed state before and after rejected and injected-failure operations (TC-07, TC-15) | Zero partial commits across tested creation, preparation and pending cancellation failures |
| NFR-04 Inventory consistency | Compare onHand, reserved and available after every stock case, including TC-08 | Available equals onHand minus reserved and remains nonnegative. Concurrent orders never over-reserve |
| NFR-05 Duplicate protection | Compare order IDs, reservation counts, stock movement counts and balances across retries (TC-09, TC-12, TC-16, TC-17, TC-26, TC-27, TC-33) | One logical effect per operation across the replay cases |
| NFR-06 Authorization | Compare the approved role/operation matrix to observed status and persisted state (TC-03, TC-18, TC-19, TC-28), with UI visibility checked separately in TC-23 | All approved role cases succeed with valid data. Denied API cases return the documented HTTP status and leave data unchanged. Manager order creation returns 403 FORBIDDEN (TC-03, D-01) |
| NFR-07 Validation | Run valid and invalid field cases for quantity, identifiers, required fields and cancellation reason (TC-04, TC-05, TC-10, TC-18, TC-32) | Invalid inputs return the documented errors and create no unintended changes |
| NFR-08 Traceability | Inspect adjustment and late cancellation audit records, then check audit read permissions and review contract and implementation immutability evidence separately (TC-05, TC-17, TC-19) | All sampled significant actions have actor, timestamp, event and linked entity. Late cancellation includes reason and previous status. Manager audit reads return 200; unauthorized reads return 403. Audit immutability requires separate implementation evidence |
| NFR-09 Operational feedback | Run TC-21, TC-22 and TC-29, exercising success, invalid input, insufficient stock, denied action and invalid transition | Each applicable UI outcome identifies the result clearly. For stale kitchen actions the board reports the conflict and refreshes (TC-29). Rejected actions leave displayed state consistent with persisted state |
| NFR-10 Role-specific UI | Compare waiter, chef and manager sessions against the approved role matrix and UI flows (TC-21–23) | Each role can access its assigned operations. Order status and inventory values are distinguishable wherever displayed |
| NFR-11 Modular design | Review C4/ADR and available implementation modules | Order, inventory, recipe, authorization and audit responsibilities have identifiable owners/boundaries in the reviewed design |
| NFR-12 Contract consistency | Use the required [OpenAPI lint check (Redocly)](https://github.com/seng321-7th-team/PantryChef/blob/develop/.github/workflows/ci.yml) and compare implemented responses, payloads and error codes separately | Reviewed contract passes lint and every selected contract case matches the approved specification |
| NFR-13 Browser compatibility | Run TC-21/22 on agreed stable Chrome and Firefox builds; record versions | Critical user flows work on both browsers with zero blocking defects |
| NFR-14 Automated verification | CI report and case-to-test mapping for reservation, concurrent orders, consumption, cancellation and authorization | Each critical rule has a passing automated scenario once implemented. [Sprint 3 readiness](https://github.com/seng321-7th-team/PantryChef/blob/develop/docs/devops/sprint3-readiness.md) plans PostgreSQL integration tests in CI and a separate Jest gate of at least 50% backend unit-test line coverage |
| NFR-15 Transaction recovery | Inject transaction failure, inspect persisted state, then retry successfully (TC-15) | No partial state persists. A valid retry produces one complete effect |

## Sprint 2 QA load-test baseline (D-02)

[Burcu accepted](https://github.com/seng321-7th-team/PantryChef/pull/82#issuecomment-7038967983) [Emre’s configuration](https://github.com/seng321-7th-team/PantryChef/pull/82#discussion_r4630664043) as the Sprint 2 QA planning baseline. This is the shared QA protocol for NFR-01 and NFR-02. Execution and measurements are pending.

| Setting | Baseline |
|---|---|
| Environment and tool | Build the local Docker Compose stack from the release tag and load seed data (IR-01, IR-02 and IR-12). Run k6 on the same machine. Record the release tag, CPU, RAM and operating system. Keep the k6 script with the other tests in the repository. |
| Users and request mix | 20 virtual users with 1 second of think time. Send 40% `GET /orders`, 40% `GET /inventory` and 20% `POST /orders`. Use a fresh `Idempotency-Key` for each new order request. |
| Dataset | Seed approximately 50 ingredients, 20 menu items and 500 existing orders. Provide enough stock to prevent expected stock shortages during order creation. |
| Timing and samples | Warm up for 1 minute and exclude it from measurement. Measure for the next 5 minutes. Collect at least 200 successful requests per endpoint in that window. |
| Latency | Calculate p95 from successful requests separately for each endpoint. Read endpoints must meet p95 ≤ 2 s and order creation with reservation must meet p95 ≤ 3 s. |
| Error budget | Set the request timeout to 10 seconds. Count unexpected failures and timeouts once per attempt. Their combined count must be at most 1% of all attempts during measurement. |

Record achieved concurrency, request counts by endpoint and response status, successful sample counts, unexpected failures, timeouts and p95 per endpoint using a documented percentile method. A run can pass only if the sample minimum, latency thresholds and error budget are all satisfied, with zero inventory invariant violations for order creation.

## Infrastructure review inputs

- [S2-25 / Issue #34](https://github.com/seng321-7th-team/PantryChef/issues/34) lists HTTPS, secrets handling and backup/restore. Ask Emre to link the agreed deployment checks and recovery targets. Verify HTTPS and secret injection in the deployed test environment and retain sanitized evidence.
- For backup/restore, perform a restore into an isolated environment and compare order, reservation and inventory consistency. Record backup age at simulated failure and time to restore service. Emre and proposed NFR-16 in #51 suggest RPO ≤24 hours and RTO ≤30 minutes. The [infrastructure requirements](https://github.com/seng321-7th-team/PantryChef/blob/develop/docs/architecture/infrastructure-requirements.md) call for a restore trial. Numerical targets and restore evidence remain pending. NFR-15 measures transaction rollback.

## Sprint 3 quality metrics and verification criteria

Owner Beyzanur Alpay · Reviewer Emre Boz · [S3-23](https://github.com/seng321-7th-team/PantryChef/issues/197) · [S3-27](https://github.com/seng321-7th-team/PantryChef/issues/115)

### Coverage scope and evidence

[PR #137](https://github.com/seng321-7th-team/PantryChef/pull/137) configures separate gates of at least 50% **lines**. Backend Jest collects production TypeScript via src/**/*.ts, including uncovered source files. The PostgreSQL-enabled CI job runs npm run test:cov and includes both unit and integration contributions. Frontend Vitest/V8 measures src/**/*.{ts,tsx}, excludes src/**/*.test.{ts,tsx} and src/test/**, and includes source mock/sample modules. Keep the source globs unchanged when comparing runs. Statements, branches and functions remain diagnostic metrics. [CI workflow](../../.github/workflows/ci.yml) · [Backend config](../../backend/package.json) · [Frontend config](../../frontend/vite.config.ts)

| Execution | Result on develop 9f5b9b0700adfd03e3fe3cc596b0b0f6cf4b1210 |
|---|---|
| Backend source unit suites only, local macOS arm64, Node 26.14.0 | 20 suites, 262 tests passed, **83.42% lines**. Selected src specs and kept the existing production source denominator. |
| Backend combined, [GitHub Actions](https://github.com/seng321-7th-team/PantryChef/actions/runs/47663639760/job/146126590535) | 24 suites, 327 tests passed, **96.07% lines**. Includes both PostgreSQL migration suites. |
| Frontend local macOS arm64, Node 26.14.0 | 12 suites, 192 tests passed, **95.82% lines**. |

After [ingredient API PR #170](https://github.com/seng321-7th-team/PantryChef/pull/170) merged, the same backend source-unit selection ran locally on develop commit 511b30e082c2015d5dbd6f04fc5362d4f7a0c02d with 21 suites, 289 passing tests and **84.90% lines**. [The combined backend CI job on that commit](https://github.com/seng321-7th-team/PantryChef/actions/runs/47676745983/job/146168186156) passed 25 suites and 354 tests with **96.42% lines** including PostgreSQL 18 migration tests. The frontend CI job passed 192 tests with **95.82% lines**.

Reproduce the backend source-unit measurement after npm ci from backend/.

```sh
env -u TEST_DATABASE_URL npm run test:cov -- --runInBand --testPathPatterns '^.*/src/.*[.]spec[.]ts$'
```

Save coverage/coverage-summary.json and the test log before another run overwrites coverage/. Record selection, commit, environment and execution date. On the release SHA, repeat unit-only and combined measurements and link both artifacts or sanitized reports. Any CI policy change belongs to S3-27. Current figures describe the baseline, while release coverage and MVP smoke remain pending.

### Proposed NFR-01 and NFR-02 protocol

Provision the same release SHA in a clean local Docker Compose stack with PostgreSQL 18. Record API/schema version, CPU, RAM, OS, Node, PostgreSQL and k6 versions. Seed approximately 50 ingredients, 20 menu items and 500 orders. Provide sufficient stock for the entire run. Use test users with valid read and waiter-write roles. Reset test data between runs.

Authenticate the test users once in k6 `setup()` and pass role-appropriate bearer tokens to the VUs. Keep login requests outside the measured route metrics and check that `JWT_EXPIRES_IN_SECONDS` covers warm-up and measurement (default 3,600 s).

Record the effective API database pool size (`POOL_MAX_CONNECTIONS`, default 10) and connection timeout (5,000 ms). Keep pool wait in the measured request latency. A pool timeout can return HTTP `503 SERVICE_UNAVAILABLE` with `Retry-After: 5`. Count that response once as an unexpected HTTP response. Count a request with no response by the 10-second client deadline as a client timeout. Link server `POOL_TIMEOUT` logs when available. [Pool timeout handling #186](https://github.com/seng321-7th-team/PantryChef/pull/186)

Use 20 concurrent VUs with 1 second think time. Warm up for 1 minute, excluded from metrics, then measure for 5 minutes. Choose 40% GET /v1/orders, 40% GET /v1/inventory and 20% POST /v1/orders. Generate a unique Idempotency-Key per new logical write. Count all attempts by route and status. Measure elapsed request duration per route, with p95 calculated over successful requests. Report achieved concurrency, successful sample counts, unexpected responses, 10-second timeouts and the inventory state before and after the run.

Proposed evaluation requires at least 200 successful samples per route, p95 ≤2 s for each read route and ≤3 s for creation, unexpected failures plus timeouts ≤1% of attempts, and zero inventory invariant violations. Report an insufficient sample count as inconclusive. Agree a longer fixed measurement window before rerunning when needed. The workload and latency thresholds require S3-03 team confirmation, and no performance run has been recorded. [S3-03 draft](https://github.com/seng321-7th-team/PantryChef/pull/130)
