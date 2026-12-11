# S3-11 — MVP Demo Scenario

**Status:** Demo implementation, complete order lifecycle verification, recorded evidence, independent reviewer approval and integration completed.

**Related issue:** [S3-11 — #150](https://github.com/seng321-7th-team/PantryChef/issues/150)

**Related pull requests:** [#151](https://github.com/seng321-7th-team/PantryChef/pull/151) (seed), [#239](https://github.com/seng321-7th-team/PantryChef/pull/239) (lifecycle verification).

## 1. Purpose

Provide repeatable demo data and demonstrate the PantryChef MVP order lifecycle, including ingredient reservation, physical stock deduction and order completion.

## 2. Prerequisites

- Node.js and backend dependencies configured according to the repository requirements.
- A running PostgreSQL instance.
- A dedicated local demo database.
- Valid backend environment variables, including `DATABASE_URL` and `JWT_SECRET`.
- A demo password supplied through `DEMO_SEED_PASSWORD`.
- Required recipe, inventory and order services integrated before running the complete scenario.

For the consolidated MVP setup and Docker instructions, refer to S3-29 (#117).

## 3. Seed setup

From the repository root:

```bash
cd backend
npm ci
npm run build
```

Configure the required environment variables in the current shell before running:

```bash
npm run seed
```

The seed entry point is `backend/src/seed/seed.ts`, executed through the compiled `dist/seed/seed.js` file.

The seed applies pending database migrations before inserting demo data.

Demo passwords must be supplied securely through `DEMO_SEED_PASSWORD`. Do not commit passwords, JWT secrets or local database credentials.

Existing demo accounts retain their stored passwords when the seed is rerun.

## 4. Demo accounts

| Username | Role | Additional permission |
| --- | --- | --- |
| `demo_manager` | MANAGER | None |
| `demo_chef` | CHEF | None |
| `demo_waiter` | WAITER | None |
| `demo_waiter_late_cancel` | WAITER | ORDER_LATE_CANCEL |

Passwords are hashed using the authentication module's `hashPassword` helper.

The privileged waiter and its permission are created within the same database transaction.

## 5. Demo catalog and inventory data

| Property | Value |
| --- | --- |
| Ingredient | Tomato |
| Unit | g |
| Low-stock threshold | 200 g |
| Menu item | Tomato Soup |
| Menu item price | 80.00 TRY |
| Recipe quantity per portion | 300 g |
| Initial physical stock before adjustment | 0 g |
| Initial reserved stock | 0 g |
| Opening stock adjustment | 1,000 g |

### Inventory and recipe integration

The ingredient, inventory record, menu item and first recipe version are now integrated and verified locally.

The implementation uses:

- `InventoryService.createStockRecord` to initialize missing inventory records.
- `RecipesService.createFirstVersion` to create the initial recipe with 300 g of Tomato.
- Existing record checks to prevent duplicate inventory records and recipe versions.

Repeated seed execution preserves existing inventory quantities and recipe versions.

The seed uses a case-insensitive ingredient lookup aligned with the database uniqueness constraint. Existing ingredient names and identifiers are preserved.

New menu items receive generated UUIDs instead of a fixed identifier. Existing demo menu items retain their identifiers on repeated seed execution.

Opening stock is recorded separately through the manager-authorized inventory adjustment API, either directly or through the Manager Inventory interface in HTTP mode.

## 6. Opening stock

Opening stock must be recorded separately from seed
execution. Use either the API method or the Manager UI
method below, not both, for the same demo run.

### 6.1 API method

1. Start the backend after running the seed.
2. Authenticate as demo_manager.
3. Obtain the Tomato ingredient ID.
4. Verify the current stock.
5. Submit POST /v1/inventory/adjustments with:
   - ingredientId: Tomato ingredient UUID
   - quantityDelta: 1000
   - reason: INITIAL_STOCK
6. Verify HTTP 201 Created.
7. Verify physical, reserved and available stock.

### 6.2 Manager UI method (HTTP mode)

Following the Docker HTTP-mode integration in
[PR #235](https://github.com/seng321-7th-team/PantryChef/pull/235),
the Docker web container uses HTTP mode by default.

Follow the consolidated setup and seed instructions
in the [repository README](../README.md).

If an existing local .env file still specifies
`VITE_ORDERS_MODE=mock`, set it to `http` or remove
that override, then rebuild the containers using:

```bash
docker compose up -d --build
```

After completing the setup and seed execution:

1. Sign in as `demo_manager`.
2. Open the Inventory screen.
3. Locate the Tomato ingredient and verify that its
   initial stock is 0 g physical, 0 g reserved and
   0 g available in the fresh demo database.
4. Select Adjust on the Tomato row.
5. In the Adjust stock dialog, enter a positive
   quantity change of 1000 g.
6. Select Opening stock (INITIAL_STOCK) as the reason.
7. Leave the optional note empty.
8. Select Save adjustment.
9. Verify the updated inventory values and stock history.

The UI submits the same manager-authorized inventory
adjustment operation as the API method.

| Inventory value | Expected result |
| --- | ---: |
| Physical stock (On hand) | 1000 g |
| Reserved stock | 0 g |
| Available stock | 1000 g |

Stock history should contain one opening-stock adjustment
with reason INITIAL_STOCK and a quantity change of +1000 g.

### 6.3 Repeatability and uncertain outcomes

The verified opening stock is 1000 g physical,
0 g reserved and 1000 g available.

A repeated INITIAL_STOCK request returns HTTP 409
DUPLICATE_RESOURCE. The rejected duplicate request
does not modify existing stock.

Following the inventory adjustment validation update in
[PR #242](https://github.com/seng321-7th-team/PantryChef/pull/242),
an uncertain response must not be interpreted as either
a confirmed success or a confirmed failure.

If the UI reports that the adjustment may have been
recorded, verify the current On hand quantity and stock
history before trying again. A requested refresh does
not guarantee that the refresh has completed successfully.

Rerunning the seed preserves existing stock quantities.

Use a fresh dedicated demo database for a repeatable
complete order lifecycle demonstration.

Never commit passwords, JWT secrets or access tokens.

**Documentation update — 11 December 2026:** The Manager
UI instructions reflect the integrated implementation
and Docker configuration at develop revision `f3b8783`.
This documentation update does not claim a new live
test execution. The historical verification results
and recorded demo evidence in Sections 7 onward
remain unchanged.

## 7. Demo steps and verified results

| Step | Order status | Physical stock | Reserved stock | Available stock |
| --- | --- | ---: | ---: | ---: |
| Confirm the opening stock as manager. | — | 1,000 g | 0 g | 1,000 g |
| As a waiter, order one portion of Tomato Soup. | PENDING | 1,000 g | 300 g | 700 g |
| As a chef, start preparing the order. | PREPARING | 700 g | 0 g | 700 g |
| As a chef, mark the order as ready. | READY | 700 g | 0 g | 700 g |

Creating the order reserves 300 g without reducing physical stock.

Starting preparation deducts 300 g from physical stock and clears the reservation.

Marking the order as ready does not deduct additional stock.

Available stock equals physical stock minus reserved stock.

Opening stock was initially verified on 6 December 2026. All four inventory states were subsequently verified against the integrated backend API and PostgreSQL on 10 December 2026. The observed values matched the expected results in every lifecycle stage. See Section 8.6 for the complete verification evidence.

## 8. Local verification evidence

### 8.1 Historical verification

**Verification date:** 5 December 2026

**Implementation commit:** `2a2be28`

**Branch:** `feature/150-demo-scenario`

**Environment:** macOS, local PostgreSQL 18, dedicated `pantrychef_s3_seed_test` database.

| Verification | Result |
| --- | --- |
| Backend build | PASS |
| ESLint | PASS |
| Database connection and migration execution | PASS |
| Seed execution | PASS |
| API health check | PASS — HTTP 200 |
| Demo account creation | PASS — 4 accounts |
| Authentication | PASS — 4/4 accounts |
| User profiles and roles | PASS — 4/4 accounts |
| Permission isolation | PASS — only the privileged waiter has ORDER_LATE_CANCEL |
| Seed rerun for users and permissions | PASS — 4 users and 1 permission record retained |
| Initial inventory record integration | PENDING |
| Recipe integration | PENDING |
| Opening stock API verification | PENDING |
| End-to-end order and stock verification | PENDING |

**Historical status:** Superseded by inventory, recipe and opening stock verification in Section 8.2, and complete order lifecycle verification in Section 8.6.

Local verification does not constitute final MVP acceptance or release-level CI evidence.

### 8.2 Inventory and recipe integration verification

**Verification date:** 6 December 2026

**Branch:** feature/150-demo-scenario

**Integrated develop revision:** a6bff08

**Local merge commit:** 6827fa6

**Tested implementation:** Local seed changes after the develop merge, subsequently recorded in commit `fa0b1b2`.

**Environment:** macOS, PostgreSQL 18, pantrychef_s3_seed_test, API port 8080.

| Verification | Observed result | Status |
| --- | --- | --- |
| Backend build | Successful | PASS |
| ESLint | No errors | PASS |
| TypeScript typecheck | No errors | PASS |
| Database migrations | Up to date | PASS |
| Seed execution | Successful | PASS |
| Demo authentication | 4/4 HTTP 200 | PASS |
| Demo account count | 4 | PASS |
| Late-cancel permission count | 1 | PASS |
| Tomato ingredient count | 1 | PASS |
| Tomato inventory count | 1 | PASS |
| Tomato Soup menu item count | 1 | PASS |
| Current recipe | Version 1 | PASS |
| Recipe line | 300 g Tomato | PASS |
| Seed repeatability | No duplicate records | PASS |
| API health | HTTP 200 | PASS |
| Stock before adjustment | 0 / 0 / 0 g | PASS |
| Manager INITIAL_STOCK | HTTP 201 | PASS |
| Opening stock | 1000 / 0 / 1000 g | PASS |
| Duplicate INITIAL_STOCK | HTTP 409 DUPLICATE_RESOURCE | PASS |
| Stock after duplicate request | Unchanged | PASS |
| Seed rerun after adjustment | Stock unchanged | PASS |
| INITIAL_STOCK movement count | 1 | PASS |

#### Recorded opening stock evidence

- Ingredient ID: 58f504c1-2487-46b3-8021-7991eea83dbb
- Stock movement ID: 7d70fe0c-9023-4ffb-9462-de811416d8a0
- Reason: INITIAL_STOCK
- Quantity: 1000 g
- Actor: demo_manager
- Timestamp: 2026-12-06T20:11:59.669Z

| Stage | Physical (g) | Reserved (g) | Available (g) | Verification |
| --- | ---: | ---: | ---: | --- |
| Opening stock | 1000 | 0 | 1000 | PASS |
| PENDING | 1000 | 300 | 700 | PENDING |
| PREPARING | 700 | 0 | 700 | PENDING |
| READY | 700 | 0 | 700 | PENDING |

**Historical status:** Status as of 6 December 2026. These stages were verified on 10 December 2026 (Section 8.6).

Verification was performed against the existing dedicated local demo database.

Fresh-database regression testing and automated seed integration testing have been completed. Complete order lifecycle verification was subsequently completed on 10 December 2026; see Section 8.6. Final reviewer confirmation was received on 10 December 2026 for commit `be10f77`.

These results do not constitute final MVP acceptance or release-level CI evidence.

### 8.3 Fresh database regression verification

**Date:** 6 December 2026

**Database:** pantrychef_s3_seed_fresh_test

| Verification | Result |
| --- | --- |
| Fresh database migrations | PASS |
| Initial seed execution | PASS |
| Demo accounts | 4 |
| Late-cancel permissions | 1 |
| Ingredients | 1 |
| Inventory records | 1 |
| Menu items | 1 |
| Recipes | 1 |
| Recipe lines | 1 |
| Stock movements | 0 |
| Initial stock values | 0 / 0 / 0 g |
| Current recipe | Version 1, 300 g Tomato |
| Second seed execution | PASS |
| Duplicate records after rerun | None |

### 8.4 Automated integration and regression testing

**Date:** 6 December 2026

**Database:** pantrychef_s3_jest_test

| Verification | Result |
| --- | --- |
| Seed refactoring | PASS |
| Build | PASS |
| Typecheck | PASS |
| ESLint | PASS |
| Seed integration tests | 6/6 PASS |
| Full backend test suites | 47/47 PASS |
| Full backend tests | 672/672 PASS |
| Failed tests | 0 |
| Statement coverage | 96.61% |
| Branch coverage | 89.73% |
| Function coverage | 97.56% |
| Line coverage | 96.59% |
| Seed line coverage | 65.30% |
| Minimum backend line coverage target | 50% - PASS |

The automated seed tests verify account roles, permission isolation,
zero initial stock, recipe creation, seed repeatability and preservation
of existing opening stock.

These are local regression results for the current feature branch,
not final release CI evidence.

### 8.5 Reviewer-requested regression improvements

**Date:** 7 December 2026

Following the review of PR #151, the seed implementation was updated to address:

- Case-insensitive ingredient lookup.
- Reuse of an existing ingredient with a different name case.
- Preservation of existing password hashes when rerun with a different seed password.
- Avoidance of fixed menu item UUID conflicts.

Three additional PostgreSQL integration regression tests were added.

**Integrated develop revision:** `f274b37`

**Local merge commit:** `cd745c8`

**Tested implementation:** Local reviewer-requested changes after the develop merge.

**Environment:** macOS, PostgreSQL 18, dedicated `pantrychef_s3_jest_test` database.

| Verification | Result |
| --- | --- |
| Backend build | PASS |
| ESLint | PASS |
| TypeScript typecheck | PASS |
| PostgreSQL connectivity | PASS |
| Case-insensitive ingredient lookup | PASS |
| Existing password hash preservation | PASS |
| Former fixed UUID collision regression | PASS |
| Seed integration tests | 9/9 PASS |
| Full backend test suites | 48/48 PASS |
| Full backend tests | 706/706 PASS |
| Failed tests | 0 |
| Statement coverage | 96.74% |
| Branch coverage | 89.48% |
| Function coverage | 97.64% |
| Line coverage | 96.71% |
| Seed line coverage | 66.66% |
| Local backend line coverage target (50%) | PASS |
| Seed integration test duration | 1.718 s |
| Full backend test duration | 9.478 s |

All three new regression tests passed.

The updated implementation preserves existing ingredient identifiers, password hashes, menu item identifiers and stock quantities during repeated seed execution.

These results represent local combined backend regression evidence. GitHub CI, reviewer approval and final MVP acceptance remain separate verification activities.

### 8.6 Complete MVP order lifecycle and recorded demo verification

**Verification date:** 10 December 2026

**Integrated develop revision:** `538c72e`

**Branch:** `feature/150-demo-lifecycle-verification`

**Environment:** macOS, Node.js 26.14.0, npm 11.21.3, PostgreSQL 18.7, NestJS API on port 8080 and Vite frontend on port 5173.

**Technical verification database:** `pantrychef_s3_demo_final`

**Recorded demonstration database:** `pantrychef_s3_demo_video`

The technical verification was performed against a fresh dedicated PostgreSQL database. A separate database was used for the recorded browser demonstration to preserve the original technical verification data.

#### Fresh database and authentication verification

| Verification | Observed result | Status |
| --- | --- | --- |
| Backend build | Successful | PASS |
| Initial database tables | 0 | PASS |
| Database migrations | 3/3 applied | PASS |
| Seed execution | Successful | PASS |
| API health | HTTP 200, application and database UP | PASS |
| Demo accounts | 4 | PASS |
| Authentication | 4/4 HTTP 200 | PASS |
| Role verification | 4/4 correct | PASS |
| Permission isolation | Only privileged waiter has ORDER_LATE_CANCEL | PASS |
| Ingredient records | 1 | PASS |
| Inventory records | 1 | PASS |
| Menu items | 1 | PASS |
| Recipes | 1 | PASS |
| Recipe lines | 1 | PASS |
| Initial orders | 0 | PASS |
| Initial stock movements | 0 | PASS |
| Initial stock | 0 / 0 / 0 g | PASS |
| Recipe version | 1 | PASS |
| Tomato quantity per portion | 300 g | PASS |
| Tomato Soup price | 80.00 TRY | PASS |

#### Actual order lifecycle results

| Stage | HTTP result | Physical (g) | Reserved (g) | Available (g) | Verification |
| --- | --- | ---: | ---: | ---: | --- |
| Opening stock | 201 Created | 1000 | 0 | 1000 | PASS |
| PENDING | 201 Created | 1000 | 300 | 700 | PASS |
| PREPARING | 200 OK | 700 | 0 | 700 | PASS |
| READY | 200 OK | 700 | 0 | 700 | PASS |

All observed stock values matched the expected inventory lifecycle.

The waiter created one order for Table 1 containing one portion of Tomato Soup. The chef transitioned the order from PENDING to PREPARING and then to READY.

The physical stock was deducted exactly once, when preparation started. Marking the order as ready did not cause an additional deduction.

#### Technical evidence identifiers

- Ingredient: `9320f3eb-40f5-4913-8f35-956b067035c8`
- Menu item: `1516c303-d112-4148-8cfd-761b4d0cd1a6`
- Opening stock movement: `097ea203-9ebd-46fe-8443-aaa593401689`
- Order: `42d1c76a-fae1-4852-8690-a77b2cef95aa`
- Order number: 1
- Order item: `fb1df941-008b-4ef4-8552-fb7dff28a1e9`
- Reservation: `8f703063-72eb-41cb-83ad-f7cb0beccb22`

| Operation | Timestamp (UTC) |
| --- | --- |
| Opening stock | 2026-12-10T17:56:32.375Z |
| Order creation | 2026-12-10T17:58:25.593Z |
| PREPARING transition | 2026-12-10T18:00:05.719Z |
| READY transition | 2026-12-10T18:01:58.306Z |

#### Idempotency and database reconciliation

| Verification | Observed result | Status |
| --- | --- | --- |
| Replay of original PREPARING request | HTTP 200, Idempotent-Replayed: true | PASS |
| New PREPARING request after READY | HTTP 409 INVALID_STATUS_TRANSITION | PASS |
| Current order status after retry | READY | PASS |
| Stock after retry | 700 / 0 / 700 g, unchanged | PASS |
| Final order count | 1 | PASS |
| Status history entries | 3 | PASS |
| Final reservation state | CONSUMED, 300 g | PASS |
| Stock movement count | 3 | PASS |
| Duplicate consumption movements | 0 | PASS |

#### Verified stock movement ledger

| Movement | Change (g) | Physical after (g) | Reserved after (g) | Actor |
| --- | ---: | ---: | ---: | --- |
| ADJUSTMENT (INITIAL_STOCK) | +1000 | 1000 | 0 | demo_manager |
| RESERVE | +300 | 1000 | 300 | demo_waiter |
| CONSUME | -300 | 700 | 0 | demo_chef |

Each movement occurred exactly once in the technical verification database.

#### Frontend integration verification

| Verification | Result |
| --- | --- |
| Frontend dependency installation | PASS |
| Frontend production build | PASS |
| Frontend development server | PASS |
| Real HTTP API mode | PASS |
| Manager authentication | PASS |
| Tomato inventory display | PASS |
| Final physical stock | 700 g |
| Final reserved stock | 0 g |
| Final available stock | 700 g |
| Stock history reconciliation | 3/3 movements matched |
| Actor reconciliation | Manager, Waiter and Chef matched |

The browser verification confirmed that the inventory and stock history displayed by the frontend matched the PostgreSQL and API results.

#### Recorded demo evidence

- File: `PantryChef-Sprint3-S3-11-Demo.mp4`
- Recording date: 10 December 2026
- Source recording duration: approximately 3 minutes 10 seconds
- Format: MP4 / H.264
- Output width: 1920 pixels
- Frame rate: 24 fps
- Audio: none; verified using ffprobe
- Demonstration environment: separate fresh local PostgreSQL demo database
- Evidence location: GitHub Issue #150

[Watch the recorded MVP demo](https://github.com/user-attachments/assets/605bea93-948f-4287-921a-d8a6f3a56b9e)

The recorded scenario covers Manager, Waiter and Chef authentication, opening stock adjustment, order creation, reservation, preparation, order completion and final stock history verification.

The recording was checked locally by the task owner and independently reviewed by Tuğçe Çevik on 10 December 2026 through PR #239.

#### Non-blocking startup observation

On a fresh database, the seed process reported PostgreSQL error 42P01 during its initial idempotency cleanup attempt, before applying the database migrations. This observation concerns seed initialization rather than normal API startup, which applies migrations before accepting requests.

All three migrations and demo seed execution subsequently completed successfully. On normal API startup, the database schema was up to date and the idempotency cleanup completed successfully.

This observation did not prevent seed execution or the verified demo lifecycle.

#### Verification conclusion

The complete demo lifecycle and associated inventory invariants were successfully verified. The recorded browser demonstration has been attached to Issue #150.

These results constitute local S3-11 verification evidence. Independent reviewer approval and integration were subsequently completed. Final MVP acceptance and release-level CI verification remain separate activities.

## 9. Dependency status

### Integrated dependencies

- #160 - Audit helper integration.
- #161 - Recipe service.
- #162 - Stock adjustment and inventory service.
- #169 - Inventory history and low-stock reads.
- #188 - Recipe and inventory endpoints.

These dependencies were merged into develop and integrated into the seed branch.

### Order lifecycle dependencies integrated

- #145 - Order creation and stock reservation; integrated through PR #209.
- #146 - Order status and stock deduction; integrated through PR #210.

Related implementation pull requests:

- [#175](https://github.com/seng321-7th-team/PantryChef/pull/175) - Menu services.
- [#209](https://github.com/seng321-7th-team/PantryChef/pull/209) - Order creation and stock reservation.
- [#210](https://github.com/seng321-7th-team/PantryChef/pull/210) - Order status transitions, stock deduction and cancellation.

Order read endpoints were integrated through #185.

The required order write operations are integrated into the tested develop revision. Complete order lifecycle verification was successfully performed on 10 December 2026, as documented in Section 8.6.

## 10. Completion criteria

- [x] Prepare and verify the four demo accounts.
- [x] Verify account and permission repeatability.
- [x] Seed the demo ingredient and menu item.
- [x] Create the initial inventory record without modifying existing stock.
- [x] Create and verify the demo recipe.
- [x] Verify opening stock through the inventory adjustment API.
- [x] Execute the complete order lifecycle.
- [x] Record actual stock values at every step.
- [x] Attach recorded demo evidence.
- [x] Complete reviewer approval.

**Owner:** Bilgesu Nacak

**Reviewer:** Tuğçe Çevik

Implementation, local verification, recorded demo evidence, independent reviewer approval and integration are complete.

### 10.1 Final reviewer approval and integration evidence

**Date:** 10 December 2026

| Verification | Evidence | Result |
| --- | --- | --- |
| Initial independent review | PR #239, commit `9ee1cab` | APPROVED |
| Required documentation corrections | 2/2 | PASS |
| Optional documentation improvements | 4/4 | PASS |
| Corrected documentation revision | `be10f77` | PASS |
| Pull request CI #653 | 5/5 jobs | PASS |
| Final reviewer confirmation | Tuğçe Çevik, commit `be10f77` | APPROVED |
| Integration into develop | Merge commit `4aa1564` | PASS |
| Post-merge CI #654 | 5/5 jobs | PASS |
| Post-merge documentation integrity | Approved and merged Git blob SHA identical | PASS |
| Completion criteria | 10/10 | PASS |

**Evidence:**

- [Initial independent reviewer approval](https://github.com/seng321-7th-team/PantryChef/pull/239#pullrequestreview-6287255686)
- [Review correction commit](https://github.com/seng321-7th-team/PantryChef/commit/be10f77743ab587ba3f7c460edbc64024a206356)
- [Final reviewer confirmation](https://github.com/seng321-7th-team/PantryChef/pull/239#issuecomment-7598940741)
- [Pull request CI #653](https://github.com/seng321-7th-team/PantryChef/actions/runs/48635340278)
- [Merged PR #239](https://github.com/seng321-7th-team/PantryChef/pull/239)
- [Integration commit](https://github.com/seng321-7th-team/PantryChef/commit/4aa1564c304141a48e201e93a0ecc955cf878f36)
- [Post-merge CI #654](https://github.com/seng321-7th-team/PantryChef/actions/runs/48637152227)

All S3-11 completion criteria have been satisfied. This record does not constitute final Sprint 3 MVP acceptance, release-level verification or submission confirmation.
