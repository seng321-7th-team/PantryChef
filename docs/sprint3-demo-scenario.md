# S3-11 — MVP Demo Scenario

**Status:** Draft — demo account verification completed; recipe, inventory integration and end-to-end verification pending.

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

The ingredient and menu item are currently seeded.

The corresponding initial inventory record and first recipe version remain pending integration of the required backend services.

The planned implementation uses:

- `InventoryService.createStockRecord` within the ingredient creation transaction.
- `RecipesService.createFirstVersion` within the menu item creation transaction.

The seed must not overwrite existing inventory quantities or create duplicate recipe versions.

Opening stock must be recorded separately through the manager-authorized inventory adjustment API.

## 6. Opening stock

As `demo_manager`, record 1,000 g of opening stock through:

`POST /v1/inventory/adjustments`

Use the reason `INITIAL_STOCK`.

A repeated INITIAL_STOCK request for the same ingredient may return `409 DUPLICATE_RESOURCE`, indicating that opening stock has already been recorded.

For a repeatable demonstration of the complete lifecycle, use a fresh dedicated demo database. Rerunning the seed alone does not reset existing orders or inventory quantities.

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

These stock values are expected results and have not yet been verified through the complete running application.

## 8. Local verification evidence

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

## 9. Outstanding dependencies

- #160 — Audit helper integration.
- #161 — Recipe service.
- #162 — Stock adjustment and inventory service.
- #169 — Inventory history and low-stock reads.
- #188 — Recipe and inventory endpoints.
- #145 — Order creation and stock reservation.
- #146 — Order status and stock deduction.

The recipe and inventory dependency chain must be integrated before the remaining seed implementation and full demo verification.

## 10. Completion criteria

- [x] Prepare and verify the four demo accounts.
- [x] Verify account and permission repeatability.
- [x] Seed the demo ingredient and menu item.
- [ ] Create the initial inventory record without modifying existing stock.
- [ ] Create and verify the demo recipe.
- [ ] Verify opening stock through the inventory adjustment API.
- [ ] Execute the complete order lifecycle.
- [ ] Record actual stock values at every step.
- [ ] Attach recorded demo evidence.
- [ ] Complete reviewer approval.

**Owner:** Bilgesu Nacak

**Reviewer:** Tuğçe Çevik

The task remains in progress until the outstanding implementation, verification and review requirements are satisfied.