# S3-11 — MVP Demo Scenario

**Status:** Draft — demo accounts, inventory, recipe and opening stock verified; complete order lifecycle and reviewer approval pending.

**Related issue:** [S3-11 — #150](https://github.com/seng321-7th-team/PantryChef/issues/150)

**Related pull request:** [#151](https://github.com/seng321-7th-team/PantryChef/pull/151)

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

Opening stock is recorded separately through the manager-authorized inventory adjustment API.

## 6. Opening stock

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

The verified opening stock is 1000 g physical, 0 g reserved and 1000 g available.

A repeated INITIAL_STOCK request returns HTTP 409 DUPLICATE_RESOURCE.

The rejected duplicate request does not modify existing stock.

Rerunning the seed preserves existing stock quantities.

Use a fresh dedicated demo database for a repeatable complete order lifecycle demonstration.

Never commit passwords, JWT secrets or access tokens.

## 7. Demo steps and expected results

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

Opening stock was verified through the running backend API on 6 December 2026. PENDING, PREPARING and READY remain expected results pending order write service integration.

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

Verification was performed against the existing dedicated local demo database.

Fresh-database regression testing and automated seed integration testing have been completed. Complete order lifecycle verification and reviewer approval remain outstanding.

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

## 9. Dependency status

### Integrated dependencies

- #160 - Audit helper integration.
- #161 - Recipe service.
- #162 - Stock adjustment and inventory service.
- #169 - Inventory history and low-stock reads.
- #188 - Recipe and inventory endpoints.

These dependencies were merged into develop and integrated into the seed branch.

### Outstanding dependencies

- #145 - Order creation and stock reservation.
- #146 - Order status and stock deduction.

Related implementation pull requests:

- [#175](https://github.com/seng321-7th-team/PantryChef/pull/175) - Menu services.
- [#209](https://github.com/seng321-7th-team/PantryChef/pull/209) - Order creation and stock reservation.
- [#210](https://github.com/seng321-7th-team/PantryChef/pull/210) - Order status transitions, stock deduction and cancellation.

Order read endpoints were integrated through #185.

Full lifecycle verification remains pending order write operations.

## 10. Completion criteria

- [x] Prepare and verify the four demo accounts.
- [x] Verify account and permission repeatability.
- [x] Seed the demo ingredient and menu item.
- [x] Create the initial inventory record without modifying existing stock.
- [x] Create and verify the demo recipe.
- [x] Verify opening stock through the inventory adjustment API.
- [ ] Execute the complete order lifecycle.
- [ ] Record actual stock values at every step.
- [ ] Attach recorded demo evidence.
- [ ] Complete reviewer approval.

**Owner:** Bilgesu Nacak

**Reviewer:** Tuğçe Çevik

The task remains in progress until the outstanding implementation, verification and review requirements are satisfied.