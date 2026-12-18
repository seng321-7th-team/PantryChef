# Sprint 4 — Demo Seed and Repeatable Fixtures

## 1. Document Information

- Task: S4-11 (#266)
- Owner: Bilgesu Nacak
- Reviewer: Tuğçe Çevik
- Status: Draft — verification in progress
- Implementation PR: #296
- Verification baseline: 55b930cdafe3db168664d868103d06a4a886677e

## 2. Purpose

Provide reproducible demo and test data for the Final
Sprint while preserving the accepted Sprint 3 baseline.

The Final fixture loader is separate from the existing
Sprint 3 seed and Docker first-start seed behavior.

## 3. Environment Isolation

| Environment | Dedicated database |
| --- | --- |
| Jury | pantrychef_s4_jury_demo |
| E2E | pantrychef_s4_e2e |
| Performance | pantrychef_s4_performance |

The loader validates the selected environment, database
URL and actual PostgreSQL database identity.

Only dedicated local PostgreSQL databases are supported
by the current CLI implementation.

Never target production, shared business databases or
historical Sprint 3 verification databases.

## 4. Prerequisites

- Node.js 26.x and npm 11 or later.
- Running local PostgreSQL instance.
- Dedicated database created before execution.
- Explicit DATABASE_URL and DEMO_SEED_PASSWORD.
- JWT_SECRET containing at least 32 bytes.
- Backend dependencies installed and build completed.

Credentials must be supplied locally and must not be
committed to the repository.

## 5. Local Jury Setup

From the repository root:

~~~bash
cd backend
npm ci
npm run build
~~~

Create the dedicated jury database once if it does not
already exist.

~~~bash
createdb pantrychef_s4_jury_demo
~~~

Configure the following variables using local credentials:

~~~bash
export FINAL_FIXTURE_ENV=jury
export DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/pantrychef_s4_jury_demo"
export JWT_SECRET="$(openssl rand -hex 32)"
export DEMO_SEED_PASSWORD="REPLACE_WITH_LOCAL_DEMO_PASSWORD"
export FINAL_TOMATO_OPENING_STOCK=1000

node dist/seed/final-demo-seed.js
~~~

Replace credential placeholders before execution.

Expected output:

~~~text
PASS | Tomato opening stock: 1000 g
PASS | Final fixture preparation completed
~~~

Repeat execution before consuming fixture stock to verify
that the same opening state is preserved.

## 6. Demo Accounts

| Username | Role | Additional permission |
| --- | --- | --- |
| demo_waiter | WAITER | None |
| demo_waiter_late_cancel | WAITER | ORDER_LATE_CANCEL |
| demo_chef | CHEF | None |
| demo_manager | MANAGER | None |

The existing Sprint 3 seed creates missing accounts.
Existing passwords are not overwritten.

## 7. Low-stock Fixtures

| Fixture | Count | Stock | Threshold | Active |
| --- | ---: | ---: | ---: | --- |
| S4 Demo Low Stock 001–051 | 51 | 100 g | 200 g | Yes |
| S4 Demo Sufficient Stock | 1 | 500 g | 200 g | Yes |
| S4 Demo Inactive Low Stock | 1 | 0 g | 200 g | No |

These fixtures support cross-page low-stock verification
and positive and negative filtering controls.

## 8. Order Lifecycle Scenario

Menu item: Tomato Soup.
Recipe requirement: 300 g of Tomato per portion.
Jury opening stock: 1000 g.

Expected values for a single-portion order:

| State | On hand | Reserved | Available |
| --- | ---: | ---: | ---: |
| Opening | 1000 | 0 | 1000 |
| Pending | 1000 | 300 | 700 |
| Preparing | 700 | 0 | 700 |
| Ready | 700 | 0 | 700 |

Pending cancellation restores the reserved quantity.

Cancellation, late-cancellation authorization, retry and
idempotency scenarios are covered by isolated automated
integration fixtures.

## 9. Repeatability and Data Protection

The loader does not reset inventory or delete existing
business records to recreate an opening state.

Matching fixture records are reused. Conflicting stock
or fixture definitions cause execution to fail.

After consuming opening stock, the loader must not be
treated as a reset mechanism.

Sequential and concurrent reruns of the completed performance
dataset were verified locally on December 17, 2026.
Concurrent first-time initialization and actual interrupted-load
recovery remain unverified.

## 10. Automated Verification

Use a dedicated integration-test database:

~~~bash
cd backend

export TEST_DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/pantrychef_s4_fixture_test"

npm test -- --runInBand \
  --testPathPatterns='seed|final-low-stock-fixtures|final-order-fixtures|final-demo-auth|environment.spec|file-variable.spec'
~~~

The integration-test database must exist before execution.

## 11. Verification Evidence — December 16, 2026

Implementation revision:
55b930cdafe3db168664d868103d06a4a886677e

Local verification:

- Regression suites: 8/8 PASS.
- Regression tests: 103/103 PASS.
- Test duration: 6.222 seconds.
- First jury loader execution: PASS.
- Second jury loader execution: PASS.
- Jury Tomato inventory: 1000/0/1000.
- Jury INITIAL_STOCK movement count: 1.
- E2E Tomato inventory remained 0/0/0.
- Performance Tomato inventory remained 0/0/0.
- No Tomato movements created in E2E or performance
  databases during the jury verification.
- Git diff whitespace verification: PASS.

These results demonstrate local sequential repeatability
and the observed isolation of Tomato opening stock.

They do not constitute formal E2E or performance acceptance.

## 12. Outstanding Coordination and Acceptance Gates

- S4-01 formal scope approval.
- Formal Staff administration scope and contract alignment;
  local Staff fixture implementation and integration tests passed.
- QA confirmation of E2E and performance stock capacity.
- Automated E2E and performance environment integration.
- Docker fixture integration coordination.
- Concurrent first-time initialization and interrupted-load
  verification; concurrent reruns of a completed dataset passed.
- Final revision CI evidence.
- Independent reviewer approval.

The E2E and performance environments support explicit
FINAL_TOMATO_OPENING_STOCK configuration. Their final
values remain pending QA coordination.

No formal Final product acceptance or release
authorization is implied by this document.


## 13. Performance Reference Dataset

### 13.1 Environment and fixture configuration

The performance loader targets only the dedicated local
`pantrychef_s4_performance` database.

The reference dataset supplements the existing demo baseline
without changing the jury or E2E fixture definitions.

| Fixture | Value |
| --- | ---: |
| Total ingredients | 55 |
| Total menu items | 20 |
| Additional performance menu items | 19 |
| Reference orders | 500 |
| Reference order status | READY |
| Portions per reference order | 1 |
| Reference ingredient opening stock | 100000 g |
| Ingredient quantity per portion | 100 g |
| Reference ingredient consumed stock | 50000 g |
| Reference ingredient remaining stock | 50000 g |
| Reference ingredient reserved stock | 0 g |
| Reference ingredient available stock | 50000 g |

The 19 performance menu items use deterministic names and
a dedicated reference ingredient. Each reference order is
created through the Waiter API and advanced through
PREPARING and READY through the Chef API.

The 500 READY orders are a locally verified candidate dataset,
not a formally approved QA status distribution.

### 13.2 Local execution

Create the dedicated local PostgreSQL database before execution.
Use valid local database credentials and the existing demo seed
password. Existing fixture accounts must use compatible credentials.

```bash
cd backend

export DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/pantrychef_s4_performance"
export FINAL_FIXTURE_ENV="performance"
export JWT_SECRET="$(openssl rand -hex 32)"
export JWT_EXPIRES_IN_SECONDS=3600

# Supply DEMO_SEED_PASSWORD securely in the local environment.
# Do not commit credentials or secret values.

unset FINAL_TOMATO_OPENING_STOCK

npm run build
node dist/seed/final-demo-seed.js
```

The technical reference dataset can be prepared without Tomato
opening stock. The proposed performance Tomato capacity of
540000 g remains pending QA confirmation and was not applied
during the December 17 verification.

### 13.3 Repeatability and recovery design

The performance loader uses persistent order markers and
deterministic idempotency keys.

Existing matching orders are reused. Missing orders are created
through the API. Existing PENDING and PREPARING orders can be
advanced to READY by the loader.

Conflicting order definitions, duplicate markers and CANCELLED
reference orders cause execution to fail.

A PostgreSQL advisory lock serializes cooperating performance
loader executions. The loader verifies the database identity
before acquiring the lock.

The API client refreshes authentication tokens proactively.
Mutation requests are not automatically retried.

Actual interrupted-load recovery, concurrent first-time
initialization and token refresh under expiration conditions
have not yet been demonstrated by dedicated runtime tests.

Final dataset verification checks reference order identities,
consumed reservations, remaining stock and movement counts.
This final verification is not a comprehensive pre-mutation
validation of every possible inconsistent existing stock state.

The loader is not a database reset or cleanup mechanism.

## 14. Verification Evidence — December 17, 2026

### 14.1 Combined automated regression

Verification target: local S4-11 performance candidate working tree.

| Check | Result |
| --- | --- |
| TypeScript typecheck | PASS |
| ESLint for changed seed files | PASS |
| Combined fixture test suites | 7/7 PASS |
| Combined fixture tests | 78/78 PASS |
| Failed tests | 0 |
| Skipped tests | 0 |
| Combined test duration | 6.701 seconds |
| Backend build | PASS |
| Git diff whitespace check | PASS |

The combined regression includes startup guards, seed definitions,
performance definitions, demo seed integration, low-stock
integration, order lifecycle integration and Staff integration.

The separate four-suite PostgreSQL integration run also passed
20/20 tests in 6.685 seconds. Those tests are included in the
78-test combined regression and must not be counted again.

The December 16 evidence is retained as historical evidence
for its original revision and test selection.

### 14.2 Real PostgreSQL performance verification

| Check | Result |
| --- | --- |
| First successful performance loader execution | PASS |
| First successful execution duration | 4.109 seconds |
| Sequential rerun | PASS |
| Sequential rerun duration | 1.801 seconds |
| Concurrent rerun processes | 2/2 PASS |
| Reference orders | 500 READY |
| Consumed reservations | 500 |
| Performance ingredient movements | 1001 |
| Other ingredient movements | 52 |
| Total stock movements | 1053 |
| Remaining reference ingredient stock | 50000 g |

The 1001 performance ingredient movements consist of one
INITIAL_STOCK adjustment, 500 RESERVE movements and
500 CONSUME movements.

Seven table fingerprints remained identical before and after
both the sequential rerun and the concurrent rerun test:

- ingredients: 55 records.
- menu_items: 20 records.
- orders: 500 records.
- order_items: 500 records.
- reservations: 500 records.
- stock_movements: 1053 records.
- inventory: 55 records.

Both concurrent processes exited successfully with exit code 0.

These durations measure fixture preparation, not API latency
benchmarks or formal performance NFR compliance.

### 14.3 Observed environment isolation

| Check | Jury | E2E | Performance |
| --- | ---: | ---: | ---: |
| Ingredients | 54 | 54 | 55 |
| Menu items | 1 | 1 | 20 |
| Orders | 0 | 0 | 500 |
| Performance ingredients | 0 | 0 | 1 |
| Performance menu items | 0 | 0 | 19 |
| Performance reference orders | 0 | 0 | 500 |
| Performance movements | 0 | 0 | 1001 |
| Tomato on hand (g) | 1000 | 0 | 0 |

Performance-specific records were observed only in the dedicated
performance database.

The separate integration test run used
`pantrychef_s4_fixture_test`. Test schema cleanup completed
successfully, and the performance database retained 500 READY
orders, 20 menu items and 1053 stock movements.

### 14.4 Local environment troubleshooting

An initial performance execution failed authentication because
the existing demo account credentials differed from the newly
prepared Staff fixture credentials.

The mismatch was verified using the application's password
verification function. Four existing demo account password
hashes were reconciled transactionally in the dedicated local
performance database only.

No source-code authentication bypass, database reset or
credential disclosure was used. The subsequent loader
execution passed.

### 14.5 Remaining acceptance limitations

The following remain open:

- Formal scope and Staff contract alignment.
- QA confirmation of Tomato stock capacity and order distribution.
- Automated E2E and performance environment integration.
- Docker fixture integration coordination.
- Actual interrupted-load recovery verification.
- Concurrent first-time initialization verification.
- Dedicated token-expiration and refresh verification.
- Final committed revision CI evidence.
- Independent reviewer approval.

The local technical evidence does not constitute formal
Final product acceptance, performance NFR acceptance or
release authorization.

## 15. Performance Fixture Coverage Remediation — December 17, 2026

### 15.1. Quality Gate Finding

The SonarQube analysis for PR #296 at revision
`5a7cb8d2a5a5dbad7799dcbe7bee0affc4cdd1c2`
reported a failed Quality Gate due to 51.1% coverage on new code,
below the required 80% threshold.

The targeted local coverage investigation identified insufficient
automated coverage of the performance fixture implementation.

### 15.2. Corrective Actions

Added 32 focused unit tests across three new test suites:

| Test suite | Tests | Result |
| --- | ---: | --- |
| final-performance-catalog.spec.ts | 13 | PASS |
| final-performance-orders.spec.ts | 16 | PASS |
| final-performance-lock.spec.ts | 3 | PASS |
| Total | 32 | PASS |

The new tests verify:

- Performance catalog creation and repeatability.
- Rejection of ambiguous or inconsistent catalog data.
- Creation and lifecycle completion of 500 reference orders.
- Reuse of completed orders without additional writes.
- Database identity and waiter account validation.
- Rejection of duplicate, cancelled or inconsistent orders.
- Reference dataset, reservation, inventory and movement validation.
- Advisory lock acquisition and release.
- Lock release following fixture preparation failure.
- Rejection of unrelated databases before lock acquisition.

No production implementation, CI configuration, SonarQube
exclusions or committed coverage thresholds were changed.

### 15.3. Targeted Combined Coverage Results

The existing seven test suites and three new unit test suites
were executed together using the isolated fixture test database.

| Source file | Previous line coverage | Updated line coverage |
| --- | ---: | ---: |
| final-demo-seed.ts | 79.05% | 79.05% |
| final-performance-fixtures.ts | 15.38% | 97.69% |
| final-staff-fixtures.ts | 93.75% | 93.75% |
| Combined targeted coverage | 51.70% | 88.09% |

Additional targeted coverage metrics:

| Metric | Result |
| --- | ---: |
| Statements | 88.13% |
| Branches | 92.05% |
| Functions | 95.45% |
| Lines | 88.09% |

The combined targeted line coverage improved by 36.39
percentage points.

### 15.4. Local Verification Evidence

| Verification | Result |
| --- | --- |
| Combined targeted test suites | 10/10 PASS |
| Combined targeted tests | 110/110 PASS |
| New unit tests | 32/32 PASS |
| TypeScript typecheck | PASS |
| ESLint for new test files | PASS |
| Backend build | PASS |
| Git diff check | PASS |
| Isolated test database identity | PASS |

The final combined test execution completed in 7.696 seconds.
No tests were reported as failed or skipped.

Coverage reports were generated outside the repository.
The targeted diagnostic command used a temporary coverage
threshold override without modifying repository configuration.

### 15.5. Verification Boundaries and Remaining Actions

The new unit tests use controlled mocks to verify fixture
logic and failure handling. They do not replace actual
PostgreSQL concurrency or interruption-recovery verification.

The targeted local coverage result is not equivalent to
SonarQube coverage on new code.

At the December 17 verification checkpoint, the following remained pending:

- CI verification of the updated candidate revision.
- SonarQube Quality Gate confirmation.
- Outstanding QA and DevOps coordination.
- Final independent reviewer approval.
- Remaining S4-11 acceptance criteria.

The CI and SonarQube items were subsequently resolved for
revision de836ac; see Section 16 for current evidence.

S4-11 remains in progress. This remediation does not
constitute final product acceptance or submission approval.

## 16. December 18 — CI, SonarQube and Docker Coordination

### 16.1. Verified Candidate

- Candidate revision: `de836ac90292cf312305cf19229964d3505d2069`.
- PR: #296.
- GitHub Actions run: #50149209964.
- CI jobs: 6/6 successful.
- SonarQube Quality Gate: PASS.
- SonarQube coverage on new code: 90.2% (required >=80%).
- SonarQube new issues: 0.
- SonarQube duplication on new code: 0.0%.

The earlier 51.1% failed Quality Gate belongs to an older
candidate and was superseded by the successful analysis.

### 16.2. DevOps Verification — December 18

Emre Boz tested candidate `de836ac` locally integrated with
develop revision `3597f25`, using Docker and empty volumes
configured for the `pantrychef_s4_e2e` database.

Reported verification:

- Host-side Final fixture loader: two runs PASS.
- Four demo accounts: authentication through nginx PASS.
- Low-stock filter: 51 expected fixtures.
- Tomato stock: 1000 g.
- No additional S4-11 implementation changes requested for
  the planned CI/E2E host-side loader integration.
- Performance environment follows the same host-side approach
  with its own database, Node.js and backend build.

Configuration boundary:

- POSTGRES_DB must remain consistently configured across
  Docker Compose startups. DevOps verified that setup rewrites
  the database URL on every startup.
- Configure POSTGRES_DB in the local .env file before the first
  startup, using the appropriate isolated database name.
- Changing POSTGRES_DB does not rename or migrate an existing
  PostgreSQL database. Preserve existing business data and volumes.
- The Final fixture loader currently does not run inside the API
  container because its environment-variable and localhost
  requirements differ from the container configuration.
- A plain `docker compose up -d` uses the default database and
  does not automatically load the Final Sprint demo fixtures.

### 16.3. Jury Demonstration Decision

The selected approach is to run the fixture loader on the host,
using the isolated `pantrychef_s4_jury_demo` database.

The S4-12 runbook must specify:

- Empty-volume initialization and persistent POSTGRES_DB
  configuration in .env before the first startup.
- Environment-specific database names:
  pantrychef_s4_jury_demo, pantrychef_s4_e2e and
  pantrychef_s4_performance.
- Consistent database configuration across restarts.
- Required Node.js version and backend build.
- Host-side fixture loader command and credentials handling.
- Expected demo accounts, low-stock fixtures and inventory.
- Explicit safety precautions for existing database volumes.

Emre was asked to align the README run instructions with
this approach. README alignment is not yet independently
verified.

### 16.4. Remaining Coordination

- QA confirmation of the proposed 540000 g Tomato stock and
  500 READY order reference dataset remains pending.
- Approved Staff scope compatibility and remaining acceptance
  criteria require final reconciliation.
- Actual first-time concurrent initialization and interrupted
  recovery are not established by mock-based unit tests.
- Independent review by Tuğçe Çevik remains pending.

The Docker verification is external DevOps evidence; it does
not constitute formal S4-11 acceptance or reviewer approval.

### 16.5. Evidence Links

- PR: https://github.com/seng321-7th-team/PantryChef/pull/296
- CI: https://github.com/seng321-7th-team/PantryChef/actions/runs/50149209964
- SonarQube: https://github.com/seng321-7th-team/PantryChef/pull/296#issuecomment-7819889527
- DevOps: https://github.com/seng321-7th-team/PantryChef/issues/266#issuecomment-7838887289
- Host-side decision: https://github.com/seng321-7th-team/PantryChef/issues/266#issuecomment-7838955239
- DevOps restart correction: https://github.com/seng321-7th-team/PantryChef/issues/266#issuecomment-7839258374

## 17. December 18 — Integrated Candidate Verification

### 17.1. Tested Revision

- Tested revision: `546445e513d27ecfd8f71921bed7db8acf465c0f`.
- Integrated develop revision: `3597f25`.
- Integration merge: `fa48b46`.
- Merge conflicts: none.

### 17.2. Regression Results

| Verification | Result |
| --- | --- |
| TypeScript typecheck | PASS |
| Full backend ESLint | PASS |
| Backend build | PASS |
| Selected regression suites | 16/16 PASS |
| Selected regression tests | 202/202 PASS |
| Failed tests | 0 |
| Skipped tests | 0 |
| Test database identity | PASS |
| Test database table cleanup | PASS |
| Git diff check | PASS |

Execution time: 8.205 seconds.

The regression includes Final seed, Staff, low-stock, order,
performance, recipe, reservation, user-service and new
stock-movement migration tests.

### 17.3. Staff Scope Reconciliation

The reduced Staff scope is documented in the S4-01 scope
decision register and integrated through PR #304.

The fixture implementation provides:

- Seed-provisioned active and inactive Waiter accounts.
- Preservation of existing account identities and hashes.
- Conflict detection instead of overwriting existing accounts.
- Initial empty permissions for dedicated Staff fixtures.
- Integration coverage for Manager activation and permission
  management, active login and inactive login rejection.

These fixture behaviors align with the reduced Staff scope.
They do not introduce user-facing account creation, role
changes or password management.

This reconciliation is limited to fixture compatibility,
not full Staff feature acceptance.

### 17.4. Environment Isolation Reconciliation

Post-regression database counts:

| Environment | Ingredients | Menu items | Orders | Stock movements |
| --- | ---: | ---: | ---: | ---: |
| Jury | 54 | 1 | 0 | 53 |
| E2E | 54 | 1 | 0 | 52 |
| Performance | 55 | 20 | 500 | 1053 |

All counts match the previous verified baseline.
No application tables remained in the isolated test database.

The count comparison supports environment isolation but is
not a complete row-level integrity comparison.

### 17.5. Remaining Actions

- Confirm final performance stock and order distribution with QA.
- Verify the integrated candidate through GitHub CI and SonarQube.
- Reconcile acceptance criteria using attributable evidence.
- Obtain independent reviewer approval.

S4-11 remains in progress.

### 17.6. Evidence Links

- Approved scope: https://github.com/seng321-7th-team/PantryChef/issues/265
- Scope integration: https://github.com/seng321-7th-team/PantryChef/pull/304
- Fixture candidate: https://github.com/seng321-7th-team/PantryChef/pull/296
