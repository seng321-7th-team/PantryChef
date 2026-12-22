# S4-24 — Final automated browser regression

Owner: Beyzanur Alpay · Reviewer: Tuğçe Çevik · [#299](https://github.com/seng321-7th-team/PantryChef/issues/299)

Implementation base: `864c62c4048f5a2191ac7d7aa2e06d008bdcff58` (develop). The corrected QA suite was committed as `a1a0c027a1ef91ce2ba16cbd4e8de6da11ae69fd` in [PR #328](https://github.com/seng321-7th-team/PantryChef/pull/328). Author-local, independent reviewer and draft CI execution evidence are recorded separately below. The suite and CI integration are merged; see [merged develop execution evidence](#merged-develop-execution-evidence--21-december-2026) for verified runs and the remaining acceptance steps. Release acceptance remains pending.

## Acceptance coverage

| #299 criterion | Matrix scenarios (browser slice) | File / evidence |
| --- | --- | --- |
| AC1 Real frontend, API and PostgreSQL | A01/A02 | `frontend/e2e/auth.e2e.ts` — real health and authenticated role; independent fixture preflight |
| AC2 Waiter, Chef and Manager journey | O01/O03/O04/O05 | `orders-lifecycle.e2e.ts` — create, reserve, prepare, ready, stock triple in the Manager UI and live API at each stage; `polling.e2e.ts` — virtual and real clock |
| AC3 Cancellation, retry and duplicate prevention | O02/O06/O07/O09/O10 | `orders-retry.e2e.ts` — pending release, two Waiters, exact and insufficient stock, authorized late cancellation, actual upstream commit with dropped client response and same key |
| AC4 Global low stock and pagination | A05/A06 | `inventory-low-stock.e2e.ts` — 51 records, 50+1, equality, controls, adjustment, 51→50 |
| AC5 Negative authorization and staff | A02/S01/S02/S03 | `auth.e2e.ts`, `staff.e2e.ts` — role denial, unauthenticated, inactive login, Manager paging, use of role/account-status filters to locate the target account, permission grant/revoke, account session invalidation |
| AC6 Repeatability and reports | Q01/G02–G05 | `playwright.config.ts`, `e2e/global-setup.ts`, separate browser runs, XML/HTML reports and failure traces |

These are browser slices of the [Final acceptance matrix](final-acceptance-matrix.md). Integration-only concurrency, audit atomicity and other matrix variants must retain their own evidence. Remaining browser coverage includes the reservation-driven low-stock boundary, 52→51 variant, inventory history and recipe/catalog workflows, full negative endpoint matrix, responsive staff layouts, keyboard navigation and real browser compatibility. Requirements freeze #267 and broader Final matrix reconciliation remain separate from the #299 browser slice. The CI integration is merged under #273; see the current evidence below.

## Isolated environment

Use a fresh dedicated Compose project with the approved [Final fixture loader](../sprint4-demo-fixtures.md). Persist `POSTGRES_DB=pantrychef_s4_e2e`, unique ports, HTTP frontend mode, `SEED_DEMO_DATA=false`, and generated local passwords/signing key in a private environment file outside Git. Never reuse a shared database. Example project name `pantrychef-e2e-299`; example ports WEB 18081, API 18080, PostgreSQL 15433. Check project names, labels, ports, and DB identity before starting or cleaning up. Use loopback API/database ports. Store credentials only in private local environment variables.

```sh
# Repository root, using a private dedicated environment file.
docker compose -p pantrychef-e2e-299 --env-file "$E2E_ENV_FILE" up -d --build --wait
docker volume ls --filter label=com.docker.compose.project=pantrychef-e2e-299
docker compose -p pantrychef-e2e-299 --env-file "$E2E_ENV_FILE" exec -T db \
  psql -U pantrychef -d pantrychef_s4_e2e -Atc 'select current_database(), version()'
```

Load the fixture from the host using the dedicated loopback `DATABASE_URL`, `JWT_SECRET`, and `DEMO_SEED_PASSWORD` from that file according to the fixture documentation:

```sh
cd backend
npm ci --ignore-scripts
npm run build
FINAL_FIXTURE_ENV=e2e FINAL_TOMATO_OPENING_STOCK=30000 node dist/seed/final-demo-seed.js
```

The E2E preflight verifies 30,000 g Tomato, no orders, 31 users and 51 active low-stock records before each independent invocation. The config requires exactly one `E2E_BROWSER` (`chromium` or `firefox`) and exposes only that project. Use one worker and reset to a verified clean fixture/snapshot before another invocation. Tests use unique table labels and perform real API compensating adjustments / pending cancellations in `finally` blocks. The exact/insufficient scenarios draft the order before changing stock or consuming its availability, so backend shortage handling is exercised without mocking the catalog. The late-cancellation user has `ORDER_LATE_CANCEL`; the two ordinary Waiters have no special permission. Completed/cancelled order history is retained within a run, and no scenario relies on another scenario's order ID or prior history. No production data or credentials belong in a report. A failed cleanup requires a clean reset before the next independent run.

Only for a confirmed disposable project, inspect its volumes and containers, then use `docker compose -p pantrychef-e2e-299 --env-file "$E2E_ENV_FILE" down -v` and recreate/load the fixture. No cleanup is authorized on unrelated projects or volumes.

## Commands and reporting

From `frontend`, set `E2E_DEMO_PASSWORD` from the private fixture password, `E2E_BASE_URL` to the isolated HTTP web address, `FINAL_FIXTURE_ENV=e2e`, and `FINAL_TOMATO_OPENING_STOCK=30000`.

```sh
npm ci --ignore-scripts
npx playwright install chromium firefox
npm run test:e2e:typecheck
npm run lint
E2E_BROWSER=chromium npm run test:e2e
# Archive evidence, verify the dedicated project/volume labels, reset, and reload the fixture.
E2E_BROWSER=firefox npm run test:e2e
```

The config rejects missing/invalid browser selection and mixed-project requests. Explicitly select a browser for every run, including test discovery. To attempt installed Google Chrome, set `E2E_BROWSER=chromium E2E_CHROMIUM_CHANNEL=chrome` in a compatible host environment. The default Chromium/Firefox projects use Playwright-managed builds.

If native browser execution is restricted, run the same package scripts inside the exact Playwright Docker image in the isolated web container network namespace. Use a separate Linux node_modules volume so the Linux runner cannot overwrite the macOS dependencies. For example, from `frontend`, after seeding and verifying the dedicated project:

```sh
docker run --rm --network container:pantrychef-e2e-299-web-1 --ipc=host \
  --mount "type=bind,src=$PWD,dst=/work" \
  --mount type=volume,src=pantrychef-e2e-299_pwdeps,dst=/work/node_modules \
  -w /work -e E2E_DEMO_PASSWORD -e E2E_BASE_URL=http://127.0.0.1 \
  -e FINAL_FIXTURE_ENV=e2e -e FINAL_TOMATO_OPENING_STOCK=30000 \
  -e E2E_BROWSER=chromium mcr.microsoft.com/playwright:v1.66.1-noble \
  sh -c 'npm ci --ignore-scripts && npm run test:e2e'
```

Archive the reports, verify the Compose project/volume labels and reset the dedicated fixture before changing `E2E_BROWSER` to `firefox`. Never reuse a mutated fixture between independent invocations.

`test-results/e2e-junit.xml`, `playwright-report/`, and `test-results/` retain JUnit, HTML, failure screenshots and traces. Preserve each run in a separate private evidence location before another invocation, since Playwright replaces its output. Traces may contain fixture credentials and tokens: restrict access and redact before uploading or sharing. CI orchestration and artifact publication belong to [#273](https://github.com/seng321-7th-team/PantryChef/issues/273), under Emre; QA maintains the test suite. Browser/engine build, viewport, locale, fixture reset identity, exact tested source SHA, and passed/failed/skipped counts must be recorded per run.

## Author-local execution evidence (20 December 2026)

- Application base SHA: `864c62c4048f5a2191ac7d7aa2e06d008bdcff58`. This section records earlier author-local execution before the final preflight corrections; the corrected suite was subsequently committed as `a1a0c027a1ef91ce2ba16cbd4e8de6da11ae69fd`.
- Host Node 26.14.0, npm 11.21.3, Playwright 1.66.1; PostgreSQL 18.7, real HTTP Compose services healthy, fixture loader confirmed 30,000 g and 27 Staff fixtures.
- Initial native Chromium attempt: 9 failed during browser launch, zero test bodies executed. macOS denied Mach service registration (`bootstrap_check_in ... Permission denied`). This is an execution environment failure, not a product assertion failure. HTML, JUnit, and traces were preserved locally. Downloaded browser builds: Chromium/Chrome for Testing 161.0.8219.4; Playwright Firefox 162.0.1. This failed launch provides no native-browser compatibility evidence; subsequent Playwright-managed executions are recorded below.
- Static checks: E2E TypeScript and frontend ESLint passed. Test discovery confirmed both configured browser projects.
- The earlier author-local execution preceded the PR CI runs. The subsequent browser CI evidence is recorded below, with its tested merge revision. Final release acceptance remains pending.

A non-loopback HTTP origin is an additional real-stack compatibility risk. The application creates idempotency keys with `crypto.randomUUID()` in the Waiter submission store and order transition/cancellation flows. Chromium on an untrusted HTTP container IP could load the UI but order submission did not dispatch. Use the loopback secure context for this candidate; verify the intended LAN deployment/security context with #259 and #270. No product workaround or mock has been introduced.

### Container execution history (before final QA preflight corrections)

| Attempt | Browser | Result | Diagnostic / interpretation |
| --- | --- | --- | --- |
| Linux container, service hostname | Chromium | 0 passed / 11 failed | Browser navigation to the single-label HTTP service hostname was refused; fixture preflight and API access worked. |
| Linux container, raw IP | Chromium | Interrupted after failures | Untrusted HTTP origin caused submission not to dispatch; fixture preflight rejected the partially modified dataset on the next attempt. |
| Linux container, loopback, first full run | Chromium | 9 passed / 2 failed / 0 skipped | Real polling used wall-clock time; Staff switch pointer click timed out. Corrected to monotonic timing on a single status request, and keyboard interaction on the switch. |
| Linux container, loopback, fresh fixture | Chromium 161.0.8219.4 | 11 passed / 0 failed / 0 skipped | JUnit verified, 60.035375 s, real polling case 41.1 s (two poll cycles). |

Linux test runner image `mcr.microsoft.com/playwright:v1.66.1-noble`, Node 26.15.1, browser versions observed using `browser.version()`: Chromium 161.0.8219.4 and Firefox 162.0.1. Both are Playwright-managed builds. Native installed Chrome/Firefox verification remains pending. All author-local diagnostic artifacts are retained privately. Draft CI reports and subsequent merged develop CI reports are linked below.

| Final local run, fresh independent fixture | Passed | Failed | Skipped | JUnit duration |
| --- | ---: | ---: | ---: | ---: |
| Chromium 161.0.8219.4 | 11 | 0 | 0 | 60.035375 s |
| Firefox 162.0.1 | 11 | 0 | 0 | 100.184728 s |
| Total | 22 | 0 | 0 | 160.220103 s |

Both invocations in the table above used the same application SHA and the earlier QA working-tree revision, independent verified clean E2E fixtures, one worker, and zero retries. Firefox real polling case took 45.2 s (two cycles); Chromium and Firefox both met the 19–26 s monotonic interval assertion between successive Pending requests. These results establish local repeatability across the two browser engines for that revision. Earlier failure evidence remains retained. At the time of these local runs, merged-revision CI/RC verification, full browser matrix reconciliation and native branded browser runs were NOT RUN. Merged develop CI has since passed; RC and native branded browser execution remain NOT RUN. Draft CI evidence for the corrected committed suite is listed separately below.

Author-local evidence (private to the author and unavailable to reviewers through GitHub) is retained in directories `chromium-final-test-results`, `chromium-final-playwright-report`, `firefox-final-test-results`, and `firefox-final-playwright-report` under `/private/tmp/pantrychef-299-evidence/`. Earlier failure traces/HTML/screenshots are preserved separately. They must be reviewed/redacted before publication.

## Final QA preflight reconciliation (20 December 2026)

Application SHA remains `864c62c4048f5a2191ac7d7aa2e06d008bdcff58`; these corrected author-local QA sources were subsequently committed as `a1a0c027a1ef91ce2ba16cbd4e8de6da11ae69fd`. The Manager browser now reloads the inventory screen and reads Tomato on page two at baseline, after reservation, after PREPARING, and after READY. Out of the starting 30,000 g with zero reservations, the respective on-hand/reserved/available quantities are 30,000/0/30,000, 30,000/300/29,700, 29,700/0/29,700, and 29,700/0/29,700. These UI assertions accompany the existing API assertions. The browser configuration now exposes exactly one explicitly selected project per invocation.

| Corrected local full-suite invocation | Passed | Failed | Skipped | JUnit duration |
| --- | ---: | ---: | ---: | ---: |
| Chromium 161.0.8219.4, independent fresh fixture | 11 | 0 | 0 | 64.858656 s |
| Firefox 162.0.1, independent fresh fixture | 11 | 0 | 0 | 69.744280 s |
| Total | 22 | 0 | 0 | 134.602936 s |

The corrected runs use PostgreSQL 18.7, Playwright 1.66.1, real HTTP Compose services over loopback, one worker and no retries. Both JUnit files and HTML reports were verified. The full-suite end-state SQL readback in each independent database confirmed Tomato 30,000/0/30,000, S4 Demo Low Stock 001 at 100/0/100, 51 qualifying active ingredients, zero ACTIVE reservations and the original active/inactive Staff states with no additional permissions. READY (1) and CANCELLED (5) history remained by design. The verified reset removed only volumes labelled `pantrychef-e2e-299`; subsequent preflight verified the empty order history and required fixture data again.

Browser guard checks rejected a missing `E2E_BROWSER` and a command requesting Chromium and Firefox concurrently (exit 1 for each). Listing either configured browser separately produced 11 tests in six files. Existing frontend Vitest ran independently: 60/60 files, 1,170/1,170 tests passed, zero failures. E2E and frontend TypeScript, ESLint and `git diff --check` passed.

As a targeted order-independence check, a third independent clean fixture ran only the exact-stock, insufficient-stock and Staff permission grant/revoke scenarios with `E2E_BROWSER=chromium npm run test:e2e -- --grep 'exact stock|insufficient stock|permission grant/revoke'`. All 3 passed, zero failed or skipped (JUnit 6.835456 s). The earlier lifecycle, low-stock and authentication tests were not executed in this invocation. SQL readback again confirmed Tomato 30,000/0/30,000, 51 qualifying ingredients, zero ACTIVE reservations and baseline Staff permissions; one CANCELLED order remained. The targeted invocation provides additional evidence for independence from preceding scenarios, while full permutation testing remains outside this run. Its reports are archived in `chromium-independent-subset-test-results` and `chromium-independent-subset-playwright-report` under the author-local private evidence directory.

Installed native Chrome 155.0.8059.80 launch timed out; installed native Firefox 153.0.3 failed to launch with Playwright. Native branded E2E execution remains NOT RUN. The containerized Playwright-managed browser results are separate evidence. The LAN secure-context finding was raised with the frontend and DevOps owners under [#259](https://github.com/seng321-7th-team/PantryChef/issues/259#issuecomment-7875460521). No production code changed. At the time of this author-local execution, merged-revision CI and RC execution were pending. See the later merged develop CI evidence; RC execution remains pending.

Corrected author-local reports (private to the author, inaccessible to reviewers through GitHub) are archived under `/private/tmp/pantrychef-299-evidence/` in `chromium-preflight-corrected-test-results`, `chromium-preflight-corrected-playwright-report`, `firefox-preflight-corrected-test-results` and `firefox-preflight-corrected-playwright-report`. Earlier reports and failure diagnostics are retained separately, including the author-local native browser launch diagnostic at `/private/tmp/pantrychef-299-native-launch.log`. Reviewers can use the published draft CI artifacts linked below for independently accessible evidence.

## Independent reviewer execution (20 December 2026)

Tuğçe Çevik independently reviewed and executed the suite at PR #328 head `a1a0c027a1ef91ce2ba16cbd4e8de6da11ae69fd`, with develop base `864c62c4048f5a2191ac7d7aa2e06d008bdcff58`. Her [formal REQUEST_CHANGES review](https://github.com/seng321-7th-team/PantryChef/pull/328#pullrequestreview-6429649633) records the following reviewer-local results:

| Independent reviewer check | Result |
| --- | --- |
| Chromium, fresh isolated Compose fixture | 11 passed / 0 failed / 0 skipped |
| E2E TypeScript and lint | PASS |
| Actual 20-second polling scenario | PASS (41.8 s) |
| Firefox, native branded Chrome/Firefox, Vitest, CI | NOT RUN by reviewer |

Reviewer environment: PostgreSQL 18.7, `pantrychef_s4_e2e`, `FINAL_FIXTURE_ENV=e2e`, 30,000 g Tomato, Playwright 1.66.1 in `mcr.microsoft.com/playwright:v1.66.1-noble`, Node 26.15.1, loopback, one worker and zero retries. These results are attributed to the reviewer and are separate from the author's 25 successful executions of 11 distinct scenarios. The requested blocking changes are documentation-only; the reviewer recorded no code-level blockers.

## Draft E2E CI evidence (#273)

CI [#889, run 50606800888, attempt 1](https://github.com/seng321-7th-team/PantryChef/actions/runs/50606800888) completed successfully on [draft PR #330](https://github.com/seng321-7th-team/PantryChef/pull/330). Both published JUnit summaries identify the combined head and tested merge SHA. The PR commit history establishes the constituent revisions:

| Revision | SHA |
| --- | --- |
| QA suite / PR #328 head | `a1a0c027a1ef91ce2ba16cbd4e8de6da11ae69fd` |
| Develop base | `864c62c4048f5a2191ac7d7aa2e06d008bdcff58` |
| Integration JUnit / PR #315 head included | `f36f79055cb98142c7f732963d611d1c10c003fd` |
| Draft PR #330 combined head | `7865e7a1a7fabc77c5e569abbd6c897f71033ce3` |
| Tested GitHub Actions merge SHA | `c360a82c3fb0f983c1b4e05045cd35b0fd2f809f` |

The [PR #330 commit history](https://github.com/seng321-7th-team/PantryChef/pull/330/commits) confirms the integration-report branch and QA suite were merged into the draft CI branch. Emre's [coordination evidence](https://github.com/seng321-7th-team/PantryChef/pull/328#issuecomment-7884481065) confirms fresh containers per browser, E2E fixture with 30,000 g Tomato, and execution through HTTP loopback.

| Draft CI browser job | Passed | Failed | Skipped | JUnit duration | Published artifact |
| --- | ---: | ---: | ---: | ---: | --- |
| [Chromium](https://github.com/seng321-7th-team/PantryChef/actions/runs/50606800888/job/156153849831) | 11 | 0 | 0 | 66.3 s | [e2e-report-chromium](https://github.com/seng321-7th-team/PantryChef/actions/runs/50606800888/artifacts/17358765044) |
| [Firefox](https://github.com/seng321-7th-team/PantryChef/actions/runs/50606800888/job/156153849652) | 11 | 0 | 0 | 81.1 s | [e2e-report-firefox](https://github.com/seng321-7th-team/PantryChef/actions/runs/50606800888/artifacts/17358481615) |
| Total executions | 22 | 0 | 0 | 147.4 s (sum of browser times) | |

Each artifact contains JUnit XML, a Markdown summary and the HTML report. Both raw XML reports and Markdown summaries were verified against CI #889, with 11 testcases and zero failures or skips each. These are 22 executions of 11 distinct scenarios. This combined draft revision is historical evidence of CI execution for the suite. Subsequent merged develop CI evidence is recorded below; RC verification and Final release acceptance remain pending. Native branded Chrome and Firefox execution remains **NOT RUN**.

## Non-blocking reviewer follow-ups

The [review](https://github.com/seng321-7th-team/PantryChef/pull/328#pullrequestreview-6429649633) recorded the following items for subsequent coordination or regression hardening. Their status remains open.

| Follow-up | Scope |
| --- | --- |
| AC5 negative authorization | Extend explicit outcomes for Chef order creation, Waiter inventory adjustment and Chef access to Manager screens. Current coverage includes /v1/users 401/403 and restricted Waiter Staff screen. |
| Staff filters | Role/account-status filters locate the account; filtered counts are not asserted. Track dedicated filtered-result assertions. |
| Staff permission switch | Investigate the earlier pointer click timeout with frontend owner; current keyboard interaction succeeds. |
| Polling | Assess real-clock 19–26 s timing sensitivity on loaded CI runners; extend deterministic interval verification if needed. |
| Lifecycle inventory lookup | Reduce dependence on Tomato being on page two and number formatting in accessible cell names. |
| Retry test | Consider capturing the HTTP outcome in the route handler and asserting it in the test body. |
| Cleanup after failures | Keep clean reset mandatory when a failure leaves PREPARING/READY history; current compensating cancellation targets PENDING orders. |
| Final execution | Merged develop CI verified in #914 and #927 (see below). Complete remaining applicable browser matrix / native branded browser and RC evidence separately. |

The scope of the requested revision is documentation only. The reviewed E2E suite is merged; this evidence update does not alter the test code.

## Merged develop execution evidence — 21 December 2026

The automated E2E suite in [PR #328](https://github.com/seng321-7th-team/PantryChef/pull/328) was [independently approved by Tuğçe Çevik](https://github.com/seng321-7th-team/PantryChef/pull/328#pullrequestreview-6430462106) at `ee7a838eac31cf1505acd0e2442b5e5184a29e97` and squash-merged at [8935cdcfd24878771429f90f34a0ece019d7bb1d](https://github.com/seng321-7th-team/PantryChef/commit/8935cdcfd24878771429f90f34a0ece019d7bb1d). The browser CI implementation in [PR #330](https://github.com/seng321-7th-team/PantryChef/pull/330) merged at [b7dfa336c4dee92fe3c1b89fcdb2fa952aaa414f](https://github.com/seng321-7th-team/PantryChef/commit/b7dfa336c4dee92fe3c1b89fcdb2fa952aaa414f). The approved test sources are unchanged by this documentation update.

| Develop CI / attempt | Exact tested commit | Browser | Passed / failed / skipped | JUnit time | Published evidence |
| --- | --- | --- | --- | --- | --- |
| [#914](https://github.com/seng321-7th-team/PantryChef/actions/runs/50671922268), 1 | `b7dfa336c4dee92fe3c1b89fcdb2fa952aaa414f` | Chromium | 11 / 0 / 0 | 64.2 s | [Chromium report](https://github.com/seng321-7th-team/PantryChef/actions/runs/50671922268/artifacts/17384029059) |
| [#914](https://github.com/seng321-7th-team/PantryChef/actions/runs/50671922268), 1 | `b7dfa336c4dee92fe3c1b89fcdb2fa952aaa414f` | Firefox | 11 / 0 / 0 | 80.4 s | [Firefox report](https://github.com/seng321-7th-team/PantryChef/actions/runs/50671922268/artifacts/17384936652) |
| [#927](https://github.com/seng321-7th-team/PantryChef/actions/runs/50873455394), 1 | `a09b74b82fbae6f6446b6cc5b058024ab6cf32dc` | Chromium | 11 / 0 / 0 | 57.8 s | [Chromium report](https://github.com/seng321-7th-team/PantryChef/actions/runs/50873455394/artifacts/17467654487) |
| [#927](https://github.com/seng321-7th-team/PantryChef/actions/runs/50873455394), 1 | `a09b74b82fbae6f6446b6cc5b058024ab6cf32dc` | Firefox | 11 / 0 / 0 | 73.8 s | [Firefox report](https://github.com/seng321-7th-team/PantryChef/actions/runs/50873455394/artifacts/17468039480) |

Both develop CI runs completed successfully (8/8 jobs). Each published browser artifact was inspected and contains `test-results/e2e-junit.xml`, `test-results/e2e-report.md` and `playwright-report/index.html`. Each XML contains exactly 11 testcase elements and zero failures, errors or skips. Each Markdown summary reports six files, matching totals, the exact develop SHA, run ID and attempt. These are 44 successful executions of the same 11 scenarios across two browser engines and two distinct merged revisions. The reports relate to genuine develop pushes, with no synthetic PR merge SHA. Earlier author-local, reviewer-local and draft #889 runs remain separate historical evidence. The CI workflow provides separate clean Docker Compose/PostgreSQL fixtures for each browser with loopback HTTP and failure artifact retention. No new manual or local browser run was performed for this evidence update.

The historical LAN UUID finding is recorded in [#259](https://github.com/seng321-7th-team/PantryChef/issues/259#issuecomment-7875460521). The secure-random fallback fix [#332](https://github.com/seng321-7th-team/PantryChef/pull/332) is merged (`5a22b8f`); the frontend owner's [non-loopback Chromium verification](https://github.com/seng321-7th-team/PantryChef/issues/259#issuecomment-7892208106) is distinct from these automated loopback E2E executions. Real second-device, cross-browser LAN and native branded browser verification are not established by these reports. Native branded Chrome/Firefox remain **NOT RUN**. Any remaining deployment/manual evidence belongs with the appropriate owner and the UI smoke task [#261](https://github.com/seng321-7th-team/PantryChef/issues/261).

### Acceptance and scope reconciliation

The [#310 QA scope confirmation](https://github.com/seng321-7th-team/PantryChef/pull/310#issuecomment-7922447483) identifies `GET /reservations` and `GET /reservations/{reservationId}` as planned, unimplemented operations outside the delivered scope. API 0.5.0 is the merged contract; proposed API 0.5.1 metadata clarification [#335](https://github.com/seng321-7th-team/PantryChef/pull/335) is pending as of this evidence update. A02 excludes those reads from implemented role-access evidence; A10 relies on implemented history and persisted reservation/audit evidence, with the database slice in [#298](https://github.com/seng321-7th-team/PantryChef/issues/298). Q01's authenticated Manager 404 availability check belongs to contract/integration verification. The browser suite continues to verify actual reservation and stock effects during order submission, preparation, completion and cancellation. No mandatory regression is removed.

| #299 criterion | Evidence on merged develop | Assessment |
| --- | --- | --- |
| AC1 — Real frontend, API and PostgreSQL without core mocks | Independent real-stack jobs, real HTTP and clean fixture preflight in both runs | PASS |
| AC2 — Authentication, Waiter order, Chef PREPARING/READY, Manager inventory | auth, orders-lifecycle and polling files; Manager UI and API stock triples | PASS |
| AC3 — Cancellation, retry and stock integrity | orders-retry file, real upstream committed request with lost response and same idempotency key, pending/late cancellation | PASS |
| AC4 — Global low stock, threshold, pagination, inactive and restock | inventory-low-stock file, 51 qualifying records, 50+1 pages, equality, inactive/above-threshold controls and 51→50 | PASS |
| AC5 — Negative access and approved staff workflows | auth and staff files, Manager-only Staff access, rejected requests, inactive login, grant/revoke and session invalidation | PASS |
| AC6 — Repeatable execution, reports, diagnostics and SHA | both merged CI runs, four independently accessible XML/Markdown/HTML artifacts, documented reset, failure diagnostics policy and historical local diagnostics | PASS |

All six #299 criteria have evidence within their approved browser scope. [#328](https://github.com/seng321-7th-team/PantryChef/pull/328) satisfies the independently reviewed implementation merge requirement; the published develop reports fulfill the merged-stack execution and accessible evidence requirements. Required direct prerequisites #266, #297, #270, #256, #257 and #258 are closed. Coordination #259 is also closed. Open #273 has its own CI policy/evidence acceptance checklist; its browser execution and reporting infrastructure is already available and verified. Open #261 covers manual UI smoke, responsive screenshots and user documentation. Neither issue is a direct prerequisite for closing #299 once the documentation follow-up is independently reviewed and merged. Recorded non-blocking reviewer follow-ups, additional matrix variants, deployment/manual checks and Final release/RC validation remain separate. No unresolved critical application failure is evidenced by the executed browser scope.

This evidence-only follow-up still requires Tuğçe's independent review and reviewed merge before the #299 acceptance checklist and closure are recorded. Formal Final acceptance matrix rows retain their existing NOT RUN status; the two merged develop CI runs provide scoped browser evidence for later Final reporting.
