# S4-24 — Final automated browser regression

Owner: Beyzanur Alpay · Reviewer: Tuğçe Çevik · [#299](https://github.com/seng321-7th-team/PantryChef/issues/299)

Implementation base: `864c62c4048f5a2191ac7d7aa2e06d008bdcff58` (develop). Local QA files are uncommitted; the SHA identifies the application sources, not a committed test revision. Final CI and release acceptance remain pending.

## Acceptance coverage

| #299 criterion | Matrix scenarios (browser slice) | File / evidence |
| --- | --- | --- |
| AC1 Real frontend, API and PostgreSQL | A01/A02 | `frontend/e2e/auth.e2e.ts` — real health and authenticated role; independent fixture preflight |
| AC2 Waiter, Chef and Manager journey | O01/O03/O04/O05 | `orders-lifecycle.e2e.ts` — create, reserve, prepare, ready, stock triple in the Manager UI and live API at each stage; `polling.e2e.ts` — virtual and real clock |
| AC3 Cancellation, retry and duplicate prevention | O02/O06/O07/O09/O10 | `orders-retry.e2e.ts` — pending release, two Waiters, exact and insufficient stock, authorized late cancellation, actual upstream commit with dropped client response and same key |
| AC4 Global low stock and pagination | A05/A06 | `inventory-low-stock.e2e.ts` — 51 records, 50+1, equality, controls, adjustment, 51→50 |
| AC5 Negative authorization and staff | A02/S01/S02/S03 | `auth.e2e.ts`, `staff.e2e.ts` — role denial, unauthenticated, inactive login, Manager paging/filtering, permission grant/revoke, account session invalidation |
| AC6 Repeatability and reports | Q01/G02–G05 | `playwright.config.ts`, `e2e/global-setup.ts`, separate browser runs, XML/HTML reports and failure traces |

These are browser slices of the [Final acceptance matrix](final-acceptance-matrix.md). Integration-only concurrency, audit atomicity and other matrix variants must retain their own evidence. Remaining browser coverage includes the reservation-driven low-stock boundary, 52→51 variant, inventory history and recipe/catalog workflows, full negative endpoint matrix, responsive staff layouts, keyboard navigation and real browser compatibility. Requirements-freeze #267 and CI #273 reconciliation remain required.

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

## Local execution evidence (20 December 2026)

- Application base SHA: `864c62c4048f5a2191ac7d7aa2e06d008bdcff58`; uncommitted QA working tree.
- Host Node 26.14.0, npm 11.21.3, Playwright 1.66.1; PostgreSQL 18.7, real HTTP Compose services healthy, fixture loader confirmed 30,000 g and 27 Staff fixtures.
- Initial native Chromium attempt: 9 failed during browser launch, zero test bodies executed. macOS denied Mach service registration (`bootstrap_check_in ... Permission denied`). This is an execution environment failure, not a product assertion failure. HTML, JUnit, and traces were preserved locally. Downloaded browser builds: Chromium/Chrome for Testing 161.0.8219.4; Playwright Firefox 162.0.1. Browser compatibility remains unverified until actual scenarios execute.
- Static checks: E2E TypeScript and frontend ESLint passed. Test discovery confirmed both configured browser projects.
- CI evidence: NOT RUN on this uncommitted candidate. No Final PASS or release acceptance is claimed.

A non-loopback HTTP origin is an additional real-stack compatibility risk. The application creates idempotency keys with `crypto.randomUUID()` in the Waiter submission store and order transition/cancellation flows. Chromium on an untrusted HTTP container IP could load the UI but order submission did not dispatch. Use the loopback secure context for this candidate; verify the intended LAN deployment/security context with #259 and #270. No product workaround or mock has been introduced.

### Container execution history (before final QA preflight corrections)

| Attempt | Browser | Result | Diagnostic / interpretation |
| --- | --- | --- | --- |
| Linux container, service hostname | Chromium | 0 passed / 11 failed | Browser navigation to the single-label HTTP service hostname was refused; fixture preflight and API access worked. |
| Linux container, raw IP | Chromium | Interrupted after failures | Untrusted HTTP origin caused submission not to dispatch; fixture preflight rejected the partially modified dataset on the next attempt. |
| Linux container, loopback, first full run | Chromium | 9 passed / 2 failed / 0 skipped | Real polling used wall-clock time; Staff switch pointer click timed out. Corrected to monotonic timing on a single status request, and keyboard interaction on the switch. |
| Linux container, loopback, fresh fixture | Chromium 161.0.8219.4 | 11 passed / 0 failed / 0 skipped | JUnit verified, 60.035375 s, real polling case 41.1 s (two poll cycles). |

Linux test runner image `mcr.microsoft.com/playwright:v1.66.1-noble`, Node 26.15.1, browser versions observed using `browser.version()`: Chromium 161.0.8219.4 and Firefox 162.0.1. Both are Playwright-managed builds. Native installed Chrome/Firefox verification remains pending. All local diagnostic artifacts are retained privately. CI report publication remains open under #273.

| Final local run, fresh independent fixture | Passed | Failed | Skipped | JUnit duration |
| --- | ---: | ---: | ---: | ---: |
| Chromium 161.0.8219.4 | 11 | 0 | 0 | 60.035375 s |
| Firefox 162.0.1 | 11 | 0 | 0 | 100.184728 s |
| Total | 22 | 0 | 0 | 160.220103 s |

Both invocations in the table above used the same application SHA and the earlier QA working-tree revision, independent verified clean E2E fixtures, one worker, and zero retries. Firefox real polling case took 45.2 s (two cycles); Chromium and Firefox both met the 19–26 s monotonic interval assertion between successive Pending requests. These results establish local repeatability across the two browser engines for that revision. Earlier failure evidence remains retained. CI/RC verification, full browser matrix reconciliation, and native branded browser runs are NOT RUN.

Reports are retained in private local evidence directories `chromium-final-test-results`, `chromium-final-playwright-report`, `firefox-final-test-results`, and `firefox-final-playwright-report` under `/private/tmp/pantrychef-299-evidence/`. Earlier failure traces/HTML/screenshots are preserved separately. They must be reviewed/redacted before publication.

## Final QA preflight reconciliation (20 December 2026)

Application SHA remains `864c62c4048f5a2191ac7d7aa2e06d008bdcff58`; the QA files are still local and uncommitted. The Manager browser now reloads the inventory screen and reads Tomato on page two at baseline, after reservation, after PREPARING, and after READY. Out of the starting 30,000 g with zero reservations, the respective on-hand/reserved/available quantities are 30,000/0/30,000, 30,000/300/29,700, 29,700/0/29,700, and 29,700/0/29,700. These UI assertions accompany the existing API assertions. The browser configuration now exposes exactly one explicitly selected project per invocation.

| Corrected local full-suite invocation | Passed | Failed | Skipped | JUnit duration |
| --- | ---: | ---: | ---: | ---: |
| Chromium 161.0.8219.4, independent fresh fixture | 11 | 0 | 0 | 64.858656 s |
| Firefox 162.0.1, independent fresh fixture | 11 | 0 | 0 | 69.744280 s |
| Total | 22 | 0 | 0 | 134.602936 s |

The corrected runs use PostgreSQL 18.7, Playwright 1.66.1, real HTTP Compose services over loopback, one worker and no retries. Both JUnit files and HTML reports were verified. The full-suite end-state SQL readback in each independent database confirmed Tomato 30,000/0/30,000, S4 Demo Low Stock 001 at 100/0/100, 51 qualifying active ingredients, zero ACTIVE reservations and the original active/inactive Staff states with no additional permissions. READY (1) and CANCELLED (5) history remained by design. The verified reset removed only volumes labelled `pantrychef-e2e-299`; subsequent preflight verified the empty order history and required fixture data again.

Browser guard checks rejected a missing `E2E_BROWSER` and a command requesting Chromium and Firefox concurrently (exit 1 for each). Listing either configured browser separately produced 11 tests in six files. Existing frontend Vitest ran independently: 60/60 files, 1,170/1,170 tests passed, zero failures. E2E and frontend TypeScript, ESLint and `git diff --check` passed.

As a targeted order-independence check, a third independent clean fixture ran only the exact-stock, insufficient-stock and Staff permission grant/revoke scenarios with `E2E_BROWSER=chromium npm run test:e2e -- --grep 'exact stock|insufficient stock|permission grant/revoke'`. All 3 passed, zero failed or skipped (JUnit 6.835456 s). The earlier lifecycle, low-stock and authentication tests were not executed in this invocation. SQL readback again confirmed Tomato 30,000/0/30,000, 51 qualifying ingredients, zero ACTIVE reservations and baseline Staff permissions; one CANCELLED order remained. The targeted invocation provides additional evidence for independence from preceding scenarios, while full permutation testing remains outside this run. Its reports are archived in `chromium-independent-subset-test-results` and `chromium-independent-subset-playwright-report` under the private evidence directory.

Installed native Chrome 155.0.8059.80 launch timed out; installed native Firefox 153.0.3 failed to launch with Playwright. Native branded E2E execution remains NOT RUN. The containerized Playwright-managed browser results are separate evidence. The LAN secure-context finding was raised with the frontend and DevOps owners under [#259](https://github.com/seng321-7th-team/PantryChef/issues/259#issuecomment-7875460521). No production code changed. CI and RC execution remain pending.

Corrected reports are archived under `/private/tmp/pantrychef-299-evidence/` in `chromium-preflight-corrected-test-results`, `chromium-preflight-corrected-playwright-report`, `firefox-preflight-corrected-test-results` and `firefox-preflight-corrected-playwright-report`. Earlier reports and failure diagnostics are retained separately, including the native browser launch diagnostic at `/private/tmp/pantrychef-299-native-launch.log`.
