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

Concurrent execution and interrupted-load recovery have
not yet been formally verified.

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
- Staff administration fixture alignment.
- QA confirmation of E2E and performance stock capacity.
- Automated E2E and performance environment integration.
- Docker fixture integration coordination.
- Concurrent and interrupted-load verification.
- Final revision CI evidence.
- Independent reviewer approval.

The E2E and performance environments support explicit
FINAL_TOMATO_OPENING_STOCK configuration. Their final
values remain pending QA coordination.

No formal Final product acceptance or release
authorization is implied by this document.
