# PantryChef – Figma Links and UI Documentation

**Course:** BM321 – Software Engineering
**Sprint:** Sprint 2
**Task:** S2-33 – Figma Links & UI Documentation
**Owner:** Tuğçe Çevik · **Reviewer:** Bilgesu Nacak
**Status:** Draft
**Sprint 3 update:** S3-36 ([#183](https://github.com/seng321-7th-team/PantryChef/issues/183)): sections 1–8 are the Sprint 2 record, section 9 is the mapping as checked on 4–5 Dec, and [section 10](#10-sprint-3-status-at-deeede2-s3-36) is the status on `develop` at `deeede2` (12 Dec).

## 1. Links

The design link and the prototype links are separate. The design link opens the file with all frames. A prototype link starts the clickable prototype at one frame.

| Purpose | Link |
|---|---|
| **Design file** (page "03 Screens v2", all 39 main frames) | https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-2 |
| **General demo prototype** (starts at the login frame `scr-01-login`) | https://www.figma.com/proto/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-1614&p=f&scaling=min-zoom&content-scaling=fixed&page-id=45%3A2&starting-point-node-id=45%3A1614&show-proto-sidebar=1 |
| **Flow 8: common states** (starts at `scr-07a-states`) | https://www.figma.com/proto/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=95-2&p=f&scaling=min-zoom&content-scaling=fixed&page-id=45%3A2&starting-point-node-id=95%3A2&show-proto-sidebar=1 |
| **Flow 9: ingredient lifecycle** (starts at `scr-04g-inventory-edit-ingredient`) | https://www.figma.com/proto/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=88-469&p=f&scaling=min-zoom&content-scaling=fixed&page-id=45%3A2&starting-point-node-id=88%3A469&show-proto-sidebar=1 |

Notes:

- The general demo link and the design link were copied from the Figma share dialog, with the personal tracking parameter (`t=`) removed. The Flow 8 and Flow 9 links use the same pattern with the node ID of their start frame.
- Flow 2 to Flow 7 and Flow 10 to Flow 13 are opened from the flow list in the prototype sidebar (`show-proto-sidebar=1`) of the general demo link.
- Sharing is set to "Anyone can view". Access results are listed in section 6.
- Use the general demo link for the sprint demonstration: it starts at login and reaches every role (see [`demo-scenario.md`](demo-scenario.md)).

## 2. Prototype flow starting points

The Figma page "03 Screens v2" defines 13 flow starting points. The names are the names in Figma.

| Figma flow | Starts at | Use |
|---|---|---|
| Flow 1 | `scr-01-login` | General demo: login, then a role button leads to that role's start screen |
| Flow 2 | `scr-03a-kitchen-board` | Chef screens. Demo path for order #1042: `scr-03a` → `scr-03b` → `scr-03c` → `scr-03e` |
| Flow 3 | `scr-04a-inventory` | Manager inventory |
| Flow 4 | `scr-05a-orders-and-audit` | Manager orders and audit log |
| Flow 5 | `scr-06a-recipes` | Manager recipes |
| Flow 6: kitchen conflict | `scr-03d-kitchen-conflict` | Order already started by another chef (`INVALID_STATUS_TRANSITION`). Not linked from Flow 2 on purpose. **Mark as ready** on #1042 leads to `scr-03e-kitchen-ready`. |
| Flow 7: duplicate ingredient | `scr-04f-new-ingredient-duplicate` | `409 DUPLICATE_RESOURCE`. Not linked from the Create button on purpose, so the success path stays unchanged. |
| Flow 8: common states | `scr-07a-states` | Loading, empty and error states (static; no clickable path) |
| Flow 9: ingredient lifecycle | `scr-04g-inventory-edit-ingredient` | Deactivate and reactivate an ingredient |
| Flow 10 - New menu item and initial recipe | `scr-06c-new-menu-item` | D-4: create a menu item with its initial recipe → `scr-06e-menu-item-created` → `scr-06h-recipes-after-create` |
| Flow 11 - Inventory history | `scr-04j-stock-movements` | D-3: stock movements and, through the Reservations tab, `scr-04k-reservations` |
| Flow 12 - Staff late-cancel permissions | `scr-08a-staff-permissions` | D-6: grant or remove `ORDER_LATE_CANCEL` for a waiter |
| Flow 13 - New menu item: zero quantity error | `scr-06f-new-menu-item-validation` | D-4 validation: "Quantity per portion must be greater than 0." Clicking the quantity field returns to `scr-06c` |

Role start frames after login: Waiter → `scr-02a-waiter-default`, Chef → `scr-03a-kitchen-board`, Manager → `scr-04a-inventory`.

**Manager navigation.** The 22 manager frames (`scr-04a` to `scr-04k`, `scr-05a`, `scr-05b`, `scr-05d`, `scr-05e`, `scr-06a` to `scr-06h`, `scr-08a`) share one menu: Inventory / Recipes / Orders & audit / Staff permissions. The selected tab has a light-blue background. Inventory history (`scr-04j`, `scr-04k`) is opened with **History** on `scr-04a` and keeps Inventory selected.

**Kitchen demo scope.** Demo interactions cover order #1042 only. On the kitchen frames, **Start preparing** on #1040 and #1043 and **Mark as ready** on #1041 are drawn at 40% opacity and have no prototype connection. The #1042 buttons on the demo path are drawn at full opacity. This is a limit of the prototype demo, not a product rule: in the application, every order in a valid state can be started or marked as ready.

**Independent scenarios.** The Waiter, Chef and Manager sections are independent, predefined Figma scenarios. Order IDs are reused across sections, but an action in one section does not update the frames of another section, except for the prototype states listed below.

**Prototype states.** Some results are shown with Figma variables on the same frames instead of separate frames. The PDF and PNG files show the start values (for example Menemen v3 with Olive oil 15 ml, Tomatoes on hand 9500 / available 9150). The changed values appear only in the clickable prototype:

| Action | Displayed result in the prototype |
|---|---|
| Cancel order on Pending #1042 (`scr-02d` or `scr-05d`) | #1042 shows `Cancelled` in the manager list and is removed from the waiter's open orders |
| Publish v4 on `scr-06b` | Menemen shows v4 and Olive oil 20 ml; the v1–v3 history stays, and existing orders keep their earlier versions |
| Save adjustment for the Tomatoes example on `scr-04b` | Tomatoes on hand 14500, reserved 350, available 14150 |
| Create ingredient on `scr-04d` (Bulgur example) | Bulgur is added with on hand, reserved and available 0. **Adjust** on Bulgur opens the existing Adjust dialog with an `INITIAL_STOCK` opening-stock example |
| Toggle late-cancel access on `scr-08a` | An unsaved-change message with Cancel and Save appears; it disappears when the toggle returns to the saved value |
| Add ingredient on `scr-06c` | Adds an Olive oil line to the initial recipe |
| Type filter on `scr-04j` | Switches between All types and RESERVE |

## 3. Frames (39)

The 20 Nov 2026 export (PDF 19:36, PNG ZIP 19:40) contains the 39 main frames of the page "03 Screens v2", each 1280 × 800. The names below are the frame names in Figma and the file names of the exported PNGs (`<name>.png`). The PDF column gives the page in `PantryChef_Prototip_v2.pdf`; the PDF follows Figma's export order, not the order of this table. Manager frames show the four-tab menu described in section 2.

| # | Frame | PDF page | Role | What it shows |
|---|---|---|---|---|
| 1 | `scr-01-login` | 23 | All | Login. Prototype-only buttons continue as Waiter, Chef or Manager. |
| 2 | `scr-01b-login-error` | 26 | All | `INVALID_CREDENTIALS` |
| 3 | `scr-01c-session-expired` | 27 | All | `UNAUTHENTICATED`, sign in again |
| 4 | `scr-02a-waiter-default` | 24 | Waiter | New order, portions available, current order, "My open orders" |
| 5 | `scr-02b-waiter-insufficient-stock` | 25 | Waiter | Order not sent: `INSUFFICIENT_STOCK` |
| 6 | `scr-02c-waiter-order-sent` | 1 | Waiter | Order #1043 sent, status `Pending` |
| 7 | `scr-02d-waiter-cancel-dialog` | 31 | Waiter | Cancel a `Pending` order, reservations released |
| 8 | `scr-03a-kitchen-board` | 2 | Chef | Board with `Pending`, `Preparing`, `Ready`; #1042 `Pending`. Counters Pending 3 / Preparing 1 / Ready 1 |
| 9 | `scr-03b-kitchen-deducting` | 3 | Chef | "Deducting stock…" on #1042 (simulated state). Counters unchanged (3 / 1 / 1) |
| 10 | `scr-03c-kitchen-preparing` | 4 | Chef | #1042 moved to `Preparing`, stock deducted once. Counters 2 / 2 / 1 |
| 11 | `scr-03d-kitchen-conflict` | 6 | Chef | "Order #1042 was already started": `INVALID_STATUS_TRANSITION`, board refreshed. Counters 2 / 2 / 1 |
| 12 | `scr-03e-kitchen-ready` | 22 | Chef | #1042 moved to `Ready`, no additional stock deducted. Counters 2 / 1 / 2 |
| 13 | `scr-04a-inventory` | 5 | Manager | Inventory: on hand, reserved, available, threshold, status; Edit and Adjust per row; **History** opens `scr-04j` |
| 14 | `scr-04b-inventory-adjust-dialog` | 9 | Manager | Stock adjustment with required reason |
| 15 | `scr-04c-inventory-adjust-error` | 10 | Manager | `NEGATIVE_AVAILABLE_STOCK` |
| 16 | `scr-04d-inventory-new-ingredient` | 11 | Manager | New ingredient: name, unit, low-stock threshold; starts with 0 stock |
| 17 | `scr-04e-new-ingredient-validation` | 19 | Manager | "Name is required." |
| 18 | `scr-04f-new-ingredient-duplicate` | 28 | Manager | `409 DUPLICATE_RESOURCE` |
| 19 | `scr-04g-inventory-edit-ingredient` | 20 | Manager | Edit ingredient: unit locked, status Active, Deactivate |
| 20 | `scr-04h-deactivate-confirm` | 29 | Manager | Deactivate confirmation |
| 21 | `scr-04i-inventory-inactive-ingredient` | 21 | Manager | Ingredient Inactive: Reactivate; Inactive badge in the list |
| 22 | `scr-04j-stock-movements` | 38 | Manager | Inventory history, Stock movements tab (D-3): Rice sample with `RESERVE`, `CONSUME`, `RELEASE` and `ADJUSTMENT` (`INITIAL_STOCK`); change, on hand after, reserved after, performed by, order or reason; filters Ingredient, Order ID, Type, Date range |
| 23 | `scr-04k-reservations` | 36 | Manager | Inventory history, Reservations tab (D-3): Rice sample with `ACTIVE`, `CONSUMED`, `RELEASED`; quantity, created, resolved, order item ID; filters Ingredient, Order ID, Status |
| 24 | `scr-05a-orders-and-audit` | 12 | Manager | Today's orders and audit log |
| 25 | `scr-05b-late-cancel-dialog` | 13 | Manager | Late cancel of a `Preparing` order, reason required (3–500 characters) |
| 26 | `scr-05c-not-permitted-403` | 14 | Waiter | `LATE_CANCEL_NOT_PERMITTED` |
| 27 | `scr-05d-pending-cancel-dialog` | 15 | Manager | Cancel a `Pending` order |
| 28 | `scr-05e-late-cancel-audit` | 16 | Manager | After a late cancel: `ORDER_LATE_CANCELLED` in the audit log |
| 29 | `scr-05f-authorized-waiter-late-cancel` | 32 | Waiter | Late-cancel dialog for a waiter with permission |
| 30 | `scr-05g-authorized-waiter-orders` | 34 | Waiter | Orders list, "Authorized waiter" preview |
| 31 | `scr-05h-authorized-waiter-late-cancelled` | 35 | Waiter | #1041 `Cancelled` after the late cancel |
| 32 | `scr-06a-recipes` | 17 | Manager | Menu items, current recipe, version history; **New menu item** opens `scr-06c` |
| 33 | `scr-06b-recipes-edit-dialog` | 18 | Manager | Edit recipe, publishes a new version |
| 34 | `scr-06c-new-menu-item` | 7 | Manager | New menu item (D-4): name, price (TRY), description, active; initial recipe with ingredient, quantity per portion and unit; "At least one ingredient is required. The initial recipe is version 1." |
| 35 | `scr-06e-menu-item-created` | 30 | Manager | Created menu item: Rice Bowl, 90.00 TRY, Active, initial recipe v1 (Rice 100 g per portion); Back to recipes, New menu item |
| 36 | `scr-06f-new-menu-item-validation` | 8 | Manager | Quantity 0: "Quantity per portion must be greater than 0." |
| 37 | `scr-06h-recipes-after-create` | 39 | Manager | Recipes list including Rice Bowl (recipe v1); the row opens the saved detail `scr-06e` |
| 38 | `scr-07a-states` | 33 | All | Loading, empty, `INTERNAL_ERROR`, connection error, `MENU_ITEM_UNAVAILABLE` (422) |
| 39 | `scr-08a-staff-permissions` | 37 | Manager | Staff permissions (D-6): active waiters Deniz Yilmaz and Elif Kaya with saved late-cancel access; "Allow late cancellation" toggle for Deniz Yilmaz; "Other permissions and account details remain unchanged." |

**Not counted.** The page "04 Optional states - excluded" holds seven optional frames (`scr-04l-stock-movements-reserve-filter`, `scr-06d-new-menu-item-add-ingredient`, `scr-06g-menu-item-created-two-ingredients`, `scr-08b-permission-grant-unsaved`, `scr-08c-permission-granted`, `scr-08d-permission-revoke-unsaved`, `scr-08e-permission-revoked`). They are not part of the delivery and are not exported. The page "05 Components" is not a screen page. The page "02 Screens — Archive (old)" holds earlier versions.

## 4. Export package

| File | Content |
|---|---|
| `docs/ui-ux/exports/PantryChef_Prototip_v2.pdf` | Figma PDF export of 20 Nov 2026 (19:36). 39 pages, 1280 × 800, one frame per page. Page numbers are in section 3. |
| `docs/ui-ux/screens/` | 39 PNG files, `<frame name>.png`, 1280 × 800, from the Figma PNG export of 20 Nov 2026 (19:40). |

Export checks (20 Nov): the 39 PNG names match the 39 frame names on "03 Screens v2"; no file is missing, extra or duplicated; every PNG and PDF page is 1280 × 800. Each PDF page matches exactly one PNG (pixel comparison at 1280 × 800). The menu text "Staff permissions" appears on the 22 manager pages, and the selected tab is the only light-blue tab on each of them. `scr-03a` to `scr-03e`, `scr-05c`, `scr-05f` to `scr-05h`, `scr-01`, `scr-01b`, `scr-01c` and `scr-02d` are pixel-identical to the 18 Nov (23:47) export; `scr-02a` to `scr-02c` and `scr-07a` differ by one anti-aliased pixel. The other manager frames changed only in the menu bar, plus the History entry on `scr-04a` and the New menu item entry on `scr-06a`.

Earlier exports (superseded): 18 Nov, 23:47 – 32 frames, before the manager menu and the D-3, D-4 and D-6 frames. 18 Nov, about 01:35 – 31 frames, `scr-04d` to `scr-04f` without the Initial stock field, #1042 shown under `Pending` beside #1040 and #1043, no `scr-03e`, no Mark as ready target. Before 01:35 – 31 frames with an optional Initial stock field.

## 5. Related documents

- User flows: [`user-flows.md`](user-flows.md) (S2-30, merged into `develop` by [PR #70](https://github.com/seng321-7th-team/PantryChef/pull/70) on 20 Nov)
- Prototype description: [`ui-prototype.md`](ui-prototype.md)
- Demo script: [`demo-scenario.md`](demo-scenario.md)
- Consistency review of the screens against the User Stories: [`ui-user-story-review.md`](ui-user-story-review.md) (S2-31, merged into `develop` by [PR #50](https://github.com/seng321-7th-team/PantryChef/pull/50) on 20 Nov)
- API contract: [`../../api/openapi.yaml`](../../api/openapi.yaml) (`develop`, version 0.2.1 since PR #91 was merged on 20 Nov; 0.2.1 changes wording only, no schema change). Ingredient and order-creation behavior in the frames follows API 0.2.0 (PR #62); `scr-04d` to `scr-04f` follow its zero-stock rule.

## 6. Verification

The checks below cover screen navigation and displayed content only, not backend behavior, stock changes, concurrency or idempotency.

| Item | Result |
|---|---|
| Design file, Flow 2 to Flow 7 opened without sign-in (private window) | Verified on 18 Nov; result screenshots recorded. Design canvas opens. Flow 2: Kitchen board, #1042 `Pending`, 3 / 1 / 1. Flow 3: Inventory. Flow 4: Orders & audit. Flow 5: Recipes. Flow 6: "Order #1042 was already started" (`INVALID_STATUS_TRANSITION`). Flow 7: New ingredient with the duplicate-name warning. |
| General demo link (Flow 1) without sign-in; demo rehearsal from Flow 1 | Verified with the 31-frame version, before the kitchen change (18 Nov). |
| Flow 8 and Flow 9 without sign-in | Verified at their start frames on 18 Nov (`scr-07a-states`, static; `scr-04g-inventory-edit-ingredient`). |
| #1042 path `scr-03a` → `scr-03b` → `scr-03c` → `scr-03e` | Prototype navigation and displayed counters verified on 18 Nov; result screenshots recorded. Ready result: 2 / 1 / 2. |
| #1042 path `scr-03d` → `scr-03e` (Flow 6) | Prototype navigation and displayed counters verified on 18 Nov; result screenshots recorded. Ready result: 2 / 1 / 2. |
| Kitchen buttons outside the #1042 demo | No prototype connection (checked in Figma). The exported buttons match the full-colour button at 40% opacity. |
| Flow 9 transitions 04g → 04h → 04i → 04g | Verified during the demo rehearsal (18 Nov). An earlier browser check also covered 04h Cancel → 04g. |
| File sharing | "Anyone can view" (checked in a signed-in Figma session). |
| Manual prototype check of the 39-frame version (20 Nov), by the task owner in the Figma prototype | Expected results seen for: the manager menu and selected tab; Keep order / Cancel order on Pending #1042; Cancel / Publish v4 and the version history on the recipe edit; Cancel / Save adjustment on the stock adjustment; Cancel / Create ingredient for Bulgur; the Bulgur `INITIAL_STOCK` opening-stock example; the unsaved-change message disappearing when the permission toggle returns to its saved value; granting, cancelling and removing the late-cancel permission with Save; creating a menu item with Olive oil, returning to the list and opening the saved detail; the Chef #1042 path Pending → Preparing → Ready. Results are listed in section 2 ("Prototype states"). |
| Reaction simulation (before the manual check) | 14 scenarios were simulated from the Figma reaction definitions. This is not a live browser test. |
| Flow 10 to Flow 13 opened without sign-in (private Chrome window) | Verified on 20 Nov: all four open at their start frames (`scr-06c-new-menu-item`, `scr-04j-stock-movements`, `scr-08a-staff-permissions`, `scr-06f-new-menu-item-validation`). Access check only; the interactions were not re-tested in this check. |
| Prototype links outside the demo scenario | Pending |
| Independent reviewer re-check of the Chef path | Approved on 19 November 2026 at `44ea8c4` ([approval](https://github.com/seng321-7th-team/PantryChef/pull/71#pullrequestreview-5982246341)). The approval covers the UI/UX prototype and documentation scope of that time (32-frame version). The commits after it up to `2bb8863` changed documentation text only (F-07 wording, links, this review record and the `develop` alignment) and were not reviewed separately. The Chef frames `scr-03a` to `scr-03e` in the 20 Nov export are pixel-identical to the approved export. |
| Review of the 39-frame additions of 20 Nov (D-3, D-4, D-6 frames, manager menu, PNG/PDF export and documentation) | D-3, D-4 and D-6 frames: Burcu approved PR #50 at `a745b47` after checking them against her decisions; her approval covers design and requirements consistency, not implementation testing ([review](https://github.com/seng321-7th-team/PantryChef/pull/50#pullrequestreview-5997276396)). Bilgesu reviewed the static exports of the seven added frames and found no blocking visual inconsistencies ([PR #71 comment](https://github.com/seng321-7th-team/PantryChef/pull/71#issuecomment-7046524812)). Neither is a live prototype interaction test or an access check. Manager menu changes on the other frames, the rest of the PNG/PDF export and the documentation updates: Pending (no separate review recorded). The 19 Nov approval does not cover them. |

Related status:

- API 0.2.0 (PR #62) and API 0.2.1 (PR #91, wording only) are merged into `develop`. Frames that follow the API are marked in `ui-prototype.md`.
- Initial stock (D-9b) is done in Figma: no Initial stock field; helper "Starts with 0 stock. Add stock using Adjust." CR-01 is confirmed in the [PR #68 review](https://github.com/seng321-7th-team/PantryChef/pull/68#pullrequestreview-5957095073). SRS FR-02, backlog US-02 and the API state the rule and are merged.

## 7. Known limits of the prototype

- The role buttons on the login frames and the "Preview as" switch on the orders frames exist only for the prototype. In the real application, the role and permissions come from the signed-in account.
- Demo interactions on the kitchen board cover order #1042 only (section 2). "Deducting stock…" in `scr-03b` is a simulated state; no backend call is made. The Chef scenario is independent and limited to #1042.
- The Waiter, Chef and Manager sections are independent scenarios; an action in one section does not change another section, except for the prototype states in section 2.
- Deactivate and Reactivate change the state immediately in the prototype (04g → 04h → 04i). They are separate actions and are **not** part of "Save changes". See `ui-prototype.md`.
- No real backend, authentication, concurrency or NFR test was performed.
- Fields use fixed sample values; there is no free-form input.
- The staff example works for Deniz Yilmaz only; Elif Kaya cannot be selected.
- Saving a staff permission does not change the separate "Preview as" role preview on the orders frames.
- In the stock history, only the All types / RESERVE type filter is interactive.
- The samples show one example of each action. They do not represent unlimited create, update or delete operations or repeated stock operations.
- The PDF and PNG files show start states. They do not show every interactive variable state of the Figma prototype.

## 8. Requirement and architecture alignment checkpoint

### Status update of 21 Nov

Checked against `develop` at `eb41d74`. SRS, refined backlog and API 0.2.1 are unchanged since `7270d63`.

- The schema ([PR #66](https://github.com/seng321-7th-team/PantryChef/pull/66)) and the ADR status update ([PR #87](https://github.com/seng321-7th-team/PantryChef/pull/87)) are merged. ADR-006 (including WAITER-only order creation) and ADR-008 are Accepted. ADR-004, ADR-005 and ADR-007 stay Proposed.
- The S2-30 user flows (PR #70), the S2-31 review (PR #50) and this document set with the 39-frame export (PR #71) are merged.
- D-3, D-4 and D-6 frames: reviewed by the product owner (PR #50 approval) and, as static exports, by the Scrum Master (PR #71 comment); see section 6. No separate review is recorded for the manager menu changes on the other frames or for the U10–U12 flows in PR #70.
- The API questions for these views in [`ui-user-story-review.md`](ui-user-story-review.md) section 7b stay open. They are not Sprint 2 release blockers; Ayşe will answer them for Sprint 3 ([PR #96 review](https://github.com/seng321-7th-team/PantryChef/pull/96#pullrequestreview-5999423412)).

### Check of 20 Nov (kept as recorded)

Checked against `develop` at `7270d63` (20 Nov): [SRS](https://github.com/seng321-7th-team/PantryChef/blob/7270d63c6d9e23b87ad46d2d0ea3f5153088af34/docs/srs.md) (PR #54), [refined backlog](https://github.com/seng321-7th-team/PantryChef/blob/7270d63c6d9e23b87ad46d2d0ea3f5153088af34/docs/product-backlog.md) (PR #55), FR/NFR (PR #51), [API 0.2.1](https://github.com/seng321-7th-team/PantryChef/blob/7270d63c6d9e23b87ad46d2d0ea3f5153088af34/api/openapi.yaml) with C4/UML/ER (PR #62; wording update PR #91), the SRS FR-14 clarification (PR #89), the ADR document (PR #64) and the consistency review (PR #68) are merged. Schema #66 is open. ADR records keep their own status; ADR-006 and ADR-008 stay Proposed while PR #87 is open. PR #50's current mapping uses FR-01–FR-14; the older FR-001–FR-027 mapping is historical. SRS and backlog are unchanged since the previous check at `e197628`.

- Waiter-only order creation: SRS FR-06, backlog US-06 AC1 and the API (`createOrder`, "Roles: WAITER") are merged into `develop`, and the Figma design keeps order creation on the waiter screen. The earlier conflict (US-06 AC1 "Waiter or Manager" at `beba8c6`) is recorded as F-07 in PR #50.
- Deactivated ingredients raise no low-stock alerts: SRS FR-14 (PR #89) and the API state this; `scr-04h` shows it in the confirmation text. #68 records CR-03 as resolved. No implementation or test covers it yet.
- The deactivation screen gap is resolved (#68 CR-04). D-3, D-4 and D-6 were decided by the product owner on 20 Nov ([decision](https://github.com/seng321-7th-team/PantryChef/pull/50#issuecomment-7038140749)). Their frames were added to the Sprint 2 prototype in the 39-frame export: Inventory history (`scr-04j`, `scr-04k`), New menu item (`scr-06c`, `scr-06e`, `scr-06f`, `scr-06h`) and Staff permissions (`scr-08a`). Team review of these frames is pending. Open API questions for these views are listed in PR #50, section 7b.

## 9. Sprint 3 MVP mapping (S3-36)

> **Dated snapshot (4–5 Dec 2026, `c13d898`).** The Figma and PNG links in 9.1 are still the ones to use. The "Observed" statements, including those in 9.2, and the open points in 9.3 describe that date; for the current status see [section 10](#10-sprint-3-status-at-deeede2-s3-36).

Sections 1–8 are the Sprint 2 prototype record and stay as they were. This section maps the Sprint 3 MVP screens to those frames. It was checked against `develop` at [`c13d898`](https://github.com/seng321-7th-team/PantryChef/tree/c13d898d2e369ce781b6354bbc163d8d3fc14058) (4 Dec 2026), which has API contract 0.3.0 ([`../../api/openapi.yaml`](../../api/openapi.yaml)).

Three things are kept apart:

- **Approved:** a product or API decision, with a link to its source.
- **Observed at `c13d898`:** what the application on `develop` does at that revision. Work that isn't on `develop` is not described as implemented.
- **Evidence:** at the checked revision the frontend is tested with the in-memory mock and scripted `fetch` responses. Nothing in this section was checked against a running API.

### 9.1 Screens and frames

The Figma links open each frame in the design file (page "03 Screens v2"). The PNG links open the 20 Nov export (section 4), which stays as the dated Sprint 2 record.

Figma check of 5 Dec 2026 (design file, read only):

- **Frames:** the page has 39 main frames, each 1280 × 800, with the same names as the 39 PNG files (17 Figma names end with a space). The Figma links use the node IDs from this check. The three start frames linked in section 1 have the same IDs.
- **Content:** each frame was rendered from the file at 1280 × 800 and compared with its PNG pixel by pixel. No content differences were found. The pixel differences were consistent with anti-aliasing: at most 132 scattered pixels per frame, none more than 29 of 255 in a colour channel. `scr-01`, `scr-01c`, `scr-02a`, `scr-02c`, `scr-03a`, `scr-05a`, `scr-07a` and `scr-08a` were also checked by eye against the rows below and section 9.2. The current frames support this mapping.
- **Not checked:** prototype interactions and connections. The #1042-only kitchen demo in section 9.2 relies on the note on the kitchen frames and the Sprint 2 check in section 6.

| MVP screen | Figma frame | PNG (20 Nov export) | Observed at `c13d898` | Approved rule or difference |
|---|---|---|---|---|
| Sign-in | [`scr-01`][scr-01-login], [`scr-01b`][scr-01b-login-error] | [`scr-01-login`](screens/scr-01-login.png), [`scr-01b-login-error`](screens/scr-01b-login-error.png) | The sign-in screen and the session logic exist with their tests, but the application doesn't use them yet. Mock mode uses the demo role preview; http mode sends requests without a token. The backend has `POST /auth/login` and `GET /auth/me`. | Login only, accounts from seed data ([#124](https://github.com/seng321-7th-team/PantryChef/issues/124#issuecomment-7323672147)). The role buttons on the frame are a prototype aid. Session rules: [`user-flows.md`](user-flows.md#sign-in-and-session) |
| Session expired | [`scr-01c`][scr-01c-session-expired] | [`scr-01c-session-expired`](screens/scr-01c-session-expired.png) | As above: the rule is in the session logic, not in the running application | A 401 on a protected request ends the session; see [`user-flows.md`](user-flows.md#sign-in-and-session) |
| Waiter: New order | [`scr-02a`][scr-02a-waiter-default], [`scr-02b`][scr-02b-waiter-insufficient-stock], [`scr-02c`][scr-02c-waiter-order-sent] | [`scr-02a-waiter-default`](screens/scr-02a-waiter-default.png), [`scr-02b-waiter-insufficient-stock`](screens/scr-02b-waiter-insufficient-stock.png), [`scr-02c-waiter-order-sent`](screens/scr-02c-waiter-order-sent.png) | Sample data. The table is a fixed sample label; Send to kitchen is disabled. The backend has no order or menu endpoints. | Optional free-text `tableLabel`, at most 20 characters, instead of choosing a table (section 9.2) |
| Waiter: My open orders | [`scr-02a`][scr-02a-waiter-default] | part of [`scr-02a-waiter-default`](screens/scr-02a-waiter-default.png) | Sample data | Own orders only; see [`user-flows.md`](user-flows.md#order-lists) |
| Waiter: cancel and late cancel | [`scr-02d`][scr-02d-waiter-cancel-dialog], [`scr-05c`][scr-05c-not-permitted-403], [`scr-05f`][scr-05f-authorized-waiter-late-cancel], [`scr-05g`][scr-05g-authorized-waiter-orders], [`scr-05h`][scr-05h-authorized-waiter-late-cancelled] | [`scr-02d-waiter-cancel-dialog`](screens/scr-02d-waiter-cancel-dialog.png), [`scr-05c-not-permitted-403`](screens/scr-05c-not-permitted-403.png), [`scr-05f`](screens/scr-05f-authorized-waiter-late-cancel.png) to [`scr-05h`](screens/scr-05h-authorized-waiter-late-cancelled.png) | Sample data; the actions are disabled | `ORDER_LATE_CANCEL` comes from seed data, not from a screen (#124) |
| Chef: kitchen board | [`scr-03a`][scr-03a-kitchen-board], [`scr-03b`][scr-03b-kitchen-deducting], [`scr-03c`][scr-03c-kitchen-preparing], [`scr-03d`][scr-03d-kitchen-conflict], [`scr-03e`][scr-03e-kitchen-ready] | [`scr-03a`](screens/scr-03a-kitchen-board.png) to [`scr-03e`](screens/scr-03e-kitchen-ready.png) | Works with the in-memory mock, including Start preparing and Mark as ready. In http mode it calls `GET /orders` and `PATCH /orders/{orderId}/status`, which the backend doesn't serve yet. Loads the first page of each column; Ready has no date limit. | Pending and Preparing from every date, Ready only from the current Europe/Istanbul day; see [`user-flows.md`](user-flows.md#order-lists) |
| Manager: inventory and ingredients | [`scr-04a`][scr-04a-inventory], [`scr-04b`][scr-04b-inventory-adjust-dialog], [`scr-04c`][scr-04c-inventory-adjust-error], [`scr-04d`][scr-04d-inventory-new-ingredient], [`scr-04e`][scr-04e-new-ingredient-validation], [`scr-04f`][scr-04f-new-ingredient-duplicate], [`scr-04g`][scr-04g-inventory-edit-ingredient], [`scr-04h`][scr-04h-deactivate-confirm], [`scr-04i`][scr-04i-inventory-inactive-ingredient] | [`scr-04a`](screens/scr-04a-inventory.png) to [`scr-04i`](screens/scr-04i-inventory-inactive-ingredient.png) | Sample data; the actions are disabled. No ingredient or inventory endpoints on the backend. | – |
| Manager: inventory history | [`scr-04j`][scr-04j-stock-movements], [`scr-04k`][scr-04k-reservations] | [`scr-04j`](screens/scr-04j-stock-movements.png), [`scr-04k`](screens/scr-04k-reservations.png) | Not built (no screen) at `c13d898`. Since then built in http mode as a panel below the stock list, without the tabs and filters of the frames (see the [user guide](sprint4-user-guide-and-smoke-record.md)) | – |
| Manager: recipes and new menu item | [`scr-06a`][scr-06a-recipes], [`scr-06b`][scr-06b-recipes-edit-dialog], [`scr-06c`][scr-06c-new-menu-item], [`scr-06e`][scr-06e-menu-item-created], [`scr-06f`][scr-06f-new-menu-item-validation], [`scr-06h`][scr-06h-recipes-after-create] | [`scr-06a`](screens/scr-06a-recipes.png) to [`scr-06h`](screens/scr-06h-recipes-after-create.png) | Recipes: sample data, actions disabled. New menu item: not built. No recipe or menu item endpoints on the backend. | – |
| Manager: orders and audit | [`scr-05a`][scr-05a-orders-and-audit], [`scr-05b`][scr-05b-late-cancel-dialog], [`scr-05d`][scr-05d-pending-cancel-dialog], [`scr-05e`][scr-05e-late-cancel-audit] | [`scr-05a`](screens/scr-05a-orders-and-audit.png), [`scr-05b`](screens/scr-05b-late-cancel-dialog.png), [`scr-05d`](screens/scr-05d-pending-cancel-dialog.png), [`scr-05e`](screens/scr-05e-late-cancel-audit.png) | Sample data; the actions are disabled | – |
| Common states | [`scr-07a`][scr-07a-states] | [`scr-07a-states`](screens/scr-07a-states.png) | Loading, empty and error states on the kitchen board only | – |
| Staff permissions | [`scr-08a`][scr-08a-staff-permissions] | [`scr-08a-staff-permissions`](screens/scr-08a-staff-permissions.png) | The sample screen is still in the manager menu at `c13d898`. Since then built in http mode (S4-38, [#321](https://github.com/seng321-7th-team/PantryChef/pull/321)): all accounts with role and status filters, paging and a Manage dialog (late-cancel access, activate or deactivate); mock mode keeps the sample screen (see the [user guide](sprint4-user-guide-and-smoke-record.md)) | Not in the Sprint 3 MVP (#124): no staff management screens or APIs |

[scr-01-login]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-1614
[scr-01b-login-error]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=82-2
[scr-01c-session-expired]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=84-48
[scr-02a-waiter-default]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-1651
[scr-02b-waiter-insufficient-stock]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-198
[scr-02c-waiter-order-sent]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-90
[scr-02d-waiter-cancel-dialog]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=94-188
[scr-03a-kitchen-board]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-3
[scr-03b-kitchen-deducting]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-1013
[scr-03c-kitchen-preparing]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-2138
[scr-03d-kitchen-conflict]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=84-185
[scr-03e-kitchen-ready]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=143-2
[scr-04a-inventory]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-309
[scr-04b-inventory-adjust-dialog]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-834
[scr-04c-inventory-adjust-error]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-467
[scr-04d-inventory-new-ingredient]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-649
[scr-04e-new-ingredient-validation]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=84-281
[scr-04f-new-ingredient-duplicate]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=94-2
[scr-04g-inventory-edit-ingredient]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=88-469
[scr-04h-deactivate-confirm]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=116-237
[scr-04i-inventory-inactive-ingredient]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=116-23
[scr-04j-stock-movements]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=180-88
[scr-04k-reservations]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=180-198
[scr-05a-orders-and-audit]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-1491
[scr-05b-late-cancel-dialog]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-1348
[scr-05c-not-permitted-403]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-1102
[scr-05d-pending-cancel-dialog]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-1207
[scr-05e-late-cancel-audit]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-2008
[scr-05f-authorized-waiter-late-cancel]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=94-322
[scr-05g-authorized-waiter-orders]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=108-33
[scr-05h-authorized-waiter-late-cancelled]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=108-142
[scr-06a-recipes]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-1905
[scr-06b-recipes-edit-dialog]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=45-1767
[scr-06c-new-menu-item]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=176-134
[scr-06e-menu-item-created]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=176-333
[scr-06f-new-menu-item-validation]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=176-268
[scr-06h-recipes-after-create]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=201-158
[scr-07a-states]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=95-2
[scr-08a-staff-permissions]: https://www.figma.com/design/5qFd8FAjX4ETh6pRipr0pD/PantryChef-Prototip?node-id=182-198

### 9.2 Differences between the prototype and the MVP

- **Table (approved):** the order has an optional free-text `tableLabel` of at most 20 characters (`OrderCreate.tableLabel` in API 0.3.0; [#156](https://github.com/seng321-7th-team/PantryChef/issues/156#issuecomment-7346503371)), with no table management or reservation. The frames show a table picker with a fixed sample value (Table 4); it is treated as a visual draft ([#156](https://github.com/seng321-7th-team/PantryChef/issues/156#issuecomment-7338901619)). Observed at `c13d898`: New order shows a fixed sample table and has no table input.
- **Staff management** is outside the MVP. Staff accounts and the late-cancel permission come from seed data ([#124](https://github.com/seng321-7th-team/PantryChef/issues/124#issuecomment-7323672147)). `scr-08a` and flow U12 stay as the Sprint 2 record.
- **Roles:** the role buttons on the login frames and the "Preview as" switch are prototype aids. Approved for the MVP: the role comes from the signed-in account. Observed at `c13d898`: the application chooses the role from the address (demo role preview).
- **Kitchen board:** the prototype connects order #1042 only; observed at `c13d898`, every order in a valid state has its action. Approved, not observed at `c13d898`: the Ready column shows only orders created during the current Europe/Istanbul day ([#181](https://github.com/seng321-7th-team/PantryChef/issues/181#issuecomment-7395698755)). The frames show fixed sample counters.
- **Unclear order result:** `scr-07a` shows general server (500) and connection errors with Retry. No frame shows an order whose result is unknown, the locked draft or a Retry of that order. The approved behavior is in [`user-flows.md`](user-flows.md#order-creation-table-and-unclear-results).

### 9.3 Open for review (Bilgesu)

- **Figma frames:** decided on 11 Dec: the Sprint 2 frames stay as the reference and are not redrawn ([product owner decision](https://github.com/seng321-7th-team/PantryChef/issues/183#issuecomment-7617361858); section 10.5).
- **Figma check:** the frames and their links were checked against the Figma file on 5 Dec (section 9.1). Prototype interactions weren't retested in Sprint 3.
- **Related work:** the screen-by-screen consistency review against the user stories is S3-04 ([#153](https://github.com/seng321-7th-team/PantryChef/issues/153)). The Sprint 3 demo, seed data and demo accounts are S3-11 ([#150](https://github.com/seng321-7th-team/PantryChef/issues/150)). This document doesn't repeat them.

## 10. Sprint 3 status at `deeede2` (S3-36)

Checked on 12 Dec 2026 against `develop` at [`deeede2`](https://github.com/seng321-7th-team/PantryChef/tree/deeede2c2982daa9e32e1f13f6b2f89091054e7e), API contract 0.4.0 ([`../../api/openapi.yaml`](../../api/openapi.yaml)). That revision includes the menu item screens of [PR #238](https://github.com/seng321-7th-team/PantryChef/pull/238) (merge commit [`e2d4453`](https://github.com/seng321-7th-team/PantryChef/commit/e2d4453f704dee43f7542d068483390784b9d029)), the waiter's cancel and late cancel of [PR #237](https://github.com/seng321-7th-team/PantryChef/pull/237) ([`f21a210`](https://github.com/seng321-7th-team/PantryChef/commit/f21a210dced947ac03127645f01061450046cb01)), the stock adjustment checks of [PR #242](https://github.com/seng321-7th-team/PantryChef/pull/242) ([`3343d3a`](https://github.com/seng321-7th-team/PantryChef/commit/3343d3a0993b136567ab95cf7213a46b2a342076)), the manager's "Active & today's orders" with Cancel and Late cancel of [PR #244](https://github.com/seng321-7th-team/PantryChef/pull/244) ([`dbab6ae`](https://github.com/seng321-7th-team/PantryChef/commit/dbab6ae4fac8803fab2e7d9c3be5768a8df39653)) and the menu refresh and Retry unlock of [PR #248](https://github.com/seng321-7th-team/PantryChef/pull/248) ([`deeede2`](https://github.com/seng321-7th-team/PantryChef/commit/deeede2c2982daa9e32e1f13f6b2f89091054e7e)). The behavior below comes from reading the code and [`../../frontend/README.md`](../../frontend/README.md); the application wasn't run for this update. What was run live, and what wasn't, is listed in the evidence of [`user-flows.md`](user-flows.md#evidence). Flow status is in [`user-flows.md`](user-flows.md#sprint-3-status-at-deeede2), screen states in [`ui-prototype.md`](ui-prototype.md#9-sprint-3-screen-states-at-deeede2-s3-36).

Status words:

- **Built:** on `develop`, and calls the API in http mode.
- **Mock-only:** shows sample data in mock mode; not connected, or not offered, in http mode.
- **Not built:** not on `develop`.
- **Out of scope:** not part of the Sprint 3 MVP.
- **Pending:** in an open pull request; not part of `develop`.

Frame coverage:

- **Linked:** a frame exists and is linked here.
- **Not linked:** a frame exists in the Figma file but this document has no link to it.
- **No frame:** none of the 39 frames of "03 Screens v2" shows it. This is a documented difference from the Sprint 2 reference; no frame is to be drawn for it ([section 10.5](#105-figma-baseline-and-pending-pull-requests)).

On 11 Dec the page "03 Screens v2" still had 39 frames, with the names listed in section 3 (names and node IDs read from the file; content and prototype interactions weren't rechecked).

### 10.1 Screens on `develop` and their frames

| Screen or state | Status | Coverage | Frame | Difference or note |
|---|---|---|---|---|
| Sign-in and wrong credentials | Built | Linked | [`scr-01`][scr-01-login], [`scr-01b`][scr-01b-login-error] | The role buttons on the frame are not in the application's sign-in form |
| Session expired | Built | Linked | [`scr-01c`][scr-01c-session-expired] | Shown as a message above the sign-in form |
| New order: menu, current order, send, not enough stock, sent | Built | Linked | [`scr-02a`][scr-02a-waiter-default], [`scr-02b`][scr-02b-waiter-insufficient-stock], [`scr-02c`][scr-02c-waiter-order-sent] | Free-text table instead of the picker. Add and + stop at the portions available. The menu is read again after an order answer, so the portions are current ([PR #248](https://github.com/seng321-7th-team/PantryChef/pull/248), [`deeede2`](https://github.com/seng321-7th-team/PantryChef/commit/deeede2c2982daa9e32e1f13f6b2f89091054e7e)) |
| My open orders | Built | Linked | [`scr-02a`][scr-02a-waiter-default] | Refresh and Load more are not drawn. Cancel and late cancel: see the rows below |
| Cancel a Pending order from My open orders ([`f21a210`](https://github.com/seng321-7th-team/PantryChef/commit/f21a210dced947ac03127645f01061450046cb01)) | Built | Linked | [`scr-02d`][scr-02d-waiter-cancel-dialog] | Reason optional; the dialog says the reserved ingredients are released. The Cancel button is the one drawn in [`scr-02a`][scr-02a-waiter-default]. Not offered in mock mode |
| Late cancel dialog for a waiter with `ORDER_LATE_CANCEL` ([`f21a210`](https://github.com/seng321-7th-team/PantryChef/commit/f21a210dced947ac03127645f01061450046cb01)) | Built | Linked | [`scr-05f`][scr-05f-authorized-waiter-late-cancel] | **Location:** it opens from **My open orders** on New order; `scr-05f` shows it opened from the **Orders** screen. Reason of 3–500 characters required; the dialog says consumed stock is not returned |
| "Late cancel" button in a My open orders row | Built | No frame | – | `scr-02a` draws no late-cancel button |
| Waiter without the permission: "Ask a manager to cancel" | Built | Linked | [`scr-02a`][scr-02a-waiter-default] | The server's `403 LATE_CANCEL_NOT_PERMITTED` shows as a message above the list; `scr-05c` ([link][scr-05c-not-permitted-403]) shows it as a banner on the Orders screen |
| Cancel answers (409, 403, 404, 422), unclear result with "Close", locked order, failed-refresh warning ([`f21a210`](https://github.com/seng321-7th-team/PantryChef/commit/f21a210dced947ac03127645f01061450046cb01)) | Built | No frame | – | See [`ui-prototype.md`](ui-prototype.md#92-rejected-and-unclear-writes) |
| Kitchen board | Built | Linked | [`scr-03a`][scr-03a-kitchen-board], [`scr-03b`][scr-03b-kitchen-deducting], [`scr-03c`][scr-03c-kitchen-preparing], [`scr-03d`][scr-03d-kitchen-conflict], [`scr-03e`][scr-03e-kitchen-ready] | Every order in a valid state has its action. Load more is not drawn |
| Inventory: stock table and low-stock filter | Built | Linked | [`scr-04a`][scr-04a-inventory] | Pages of 50 rows. At `deeede2` the low-stock banner counted the shown page only; since #257 it counts every alert of `GET /inventory/low-stock-alerts`, whatever the filters and page, and names the first 10 |
| Adjust stock and its stock error | Built | Linked | [`scr-04b`][scr-04b-inventory-adjust-dialog], [`scr-04c`][scr-04c-inventory-adjust-error] | Disabled in mock mode |
| New ingredient, validation, duplicate name | Built (also works in mock mode) | Linked | [`scr-04d`][scr-04d-inventory-new-ingredient], [`scr-04e`][scr-04e-new-ingredient-validation], [`scr-04f`][scr-04f-new-ingredient-duplicate] | – |
| Edit, deactivate and reactivate an ingredient | Built | Linked | [`scr-04g`][scr-04g-inventory-edit-ingredient], [`scr-04h`][scr-04h-deactivate-confirm], [`scr-04i`][scr-04i-inventory-inactive-ingredient] | Disabled in mock mode |
| Stock history (movements) | Built | Linked | [`scr-04j`][scr-04j-stock-movements] | Opens below the stock table. No filters and no Reservations tab |
| Reservations | Not built | Linked | [`scr-04k`][scr-04k-reservations] | The backend has no reservations endpoint |
| Recipes: list, current recipe, versions | Built | Linked | [`scr-06a`][scr-06a-recipes] | The selected item also shows its price and description |
| New menu item with its initial recipe ([`e2d4453`](https://github.com/seng321-7th-team/PantryChef/commit/e2d4453f704dee43f7542d068483390784b9d029)) | Built | Linked | [`scr-06c`][scr-06c-new-menu-item], [`scr-06f`][scr-06f-new-menu-item-validation], [`scr-06e`][scr-06e-menu-item-created], [`scr-06h`][scr-06h-recipes-after-create] | Ingredient is a select with Remove per line; errors appear under the field and Create stays enabled; Back to recipes doesn't select the new item. Disabled in mock mode |
| Edit menu item details ([`e2d4453`](https://github.com/seng321-7th-team/PantryChef/commit/e2d4453f704dee43f7542d068483390784b9d029)) | Built | No frame | – | Disabled or not shown in mock mode |
| Archive and restore a menu item ([`e2d4453`](https://github.com/seng321-7th-team/PantryChef/commit/e2d4453f704dee43f7542d068483390784b9d029)) | Built | No frame | – | In the Edit details dialog |
| "Archived" badge on menu items ([`e2d4453`](https://github.com/seng321-7th-team/PantryChef/commit/e2d4453f704dee43f7542d068483390784b9d029)) | Built | No frame | – | – |
| Edit recipe | Built | Linked | [`scr-06b`][scr-06b-recipes-edit-dialog] | Disabled in mock mode |
| Orders & audit: audit log | Built | Linked | [`scr-05a`][scr-05a-orders-and-audit], [`scr-05e`][scr-05e-late-cancel-audit] | Paged list; entity names and `details` aren't shown |
| Orders & audit: "Active & today's orders" ([PR #244](https://github.com/seng321-7th-team/PantryChef/pull/244), [`dbab6ae`](https://github.com/seng321-7th-team/PantryChef/commit/dbab6ae4fac8803fab2e7d9c3be5768a8df39653)) | Built | Linked | [`scr-05a`][scr-05a-orders-and-audit] | The panel is titled "Active & today's orders" where the frame says "Today's orders"; the page heading stays "Orders & audit log". Rows also show the created date and time, creator and total. In mock mode the list shows the in-memory mock orders; the audit log stays sample data |
| Manager Cancel (Pending) and Late cancel (Preparing, Ready) ([`dbab6ae`](https://github.com/seng321-7th-team/PantryChef/commit/dbab6ae4fac8803fab2e7d9c3be5768a8df39653)) | Built | Linked | [`scr-05d`][scr-05d-pending-cancel-dialog], [`scr-05b`][scr-05b-late-cancel-dialog] | Cancelled rows have no action. Late cancel is offered by `canLateCancel`: a manager, or a waiter with `ORDER_LATE_CANCEL`. Same dialog and notices as My open orders |
| Unclear result, locked order and failed-refresh warning on the manager's list ([`dbab6ae`](https://github.com/seng321-7th-team/PantryChef/commit/dbab6ae4fac8803fab2e7d9c3be5768a8df39653)) | Built | No frame | – | As on My open orders |
| Waiter: Orders screen (changed by #256, see 10.6) | Built | Linked | [`scr-05c`][scr-05c-not-permitted-403], [`scr-05g`][scr-05g-authorized-waiter-orders], [`scr-05h`][scr-05h-authorized-waiter-late-cancelled] | In http mode the waiter's own orders with cancel and late cancel; mock mode keeps the sample list with disabled actions. The 403 banner and the "Preview as" switch aren't built |
| Staff permissions (changed by #258, see 10.7) | Built | Linked | [`scr-08a`][scr-08a-staff-permissions] | In http mode all staff accounts with filters, paging, account status and late-cancel access; mock mode keeps the sample screen |
| Loading, empty and error states | Built | Linked (generic cards only) | [`scr-07a`][scr-07a-states] | No screen-specific frames |
| Unclear result of a new order: Retry, 10-minute limit, duplicate warning | Built | No frame | – | – |
| Sign out while an order is unconfirmed | Built | No frame | – | – |
| Checking the session, and a failed check | Built | No frame | – | – |
| Wrong role, screen outside this version, page not found | Built | No frame | – | – |
| Unclear result of a kitchen status change | Built | No frame | – | – |
| Unclear result in New ingredient, Edit ingredient, Adjust stock, Edit recipe, New menu item and Edit details | Built | No frame | – | – |
| Inventory filter All / Active only / Inactive only | Built | No frame | – | – |
| Paging and Load more on lists | Built | No frame | – | – |
| Narrow-screen layouts | Built | No frame | – | The frames are 1280 × 800 only |

**Not linked.** All 39 main frames are linked in 9.1. The seven frames on "04 Optional states - excluded" (section 3) exist without links. None of them is needed for a screen on `develop`; `scr-06d` and `scr-06g` are two-ingredient variants of New menu item.

### 10.2 Pending pull requests

None of the screens in 10.1 is pending: [PR #237](https://github.com/seng321-7th-team/PantryChef/pull/237), [PR #238](https://github.com/seng321-7th-team/PantryChef/pull/238), [PR #244](https://github.com/seng321-7th-team/PantryChef/pull/244) and [PR #248](https://github.com/seng321-7th-team/PantryChef/pull/248) are merged, and their rows are in 10.1.

### 10.3 Differences between the prototype and the MVP

The approved differences of 9.2 still apply. Approved Sprint 3 requirements and business rules take precedence over the prototype. On `develop` at `deeede2`:

- **Table:** New order has the optional free-text field, at most 20 characters, as approved.
- **Roles:** in http mode the role comes from the signed-in account, and the menu shows that role only. Mock mode keeps the demo role choice.
- **Staff management:** not offered in http mode; opening its address says the screen isn't part of this version (changed by #258, see 10.7).
- **Kitchen board:** Pending and Preparing show every date; Ready shows only orders created during the current Europe/Istanbul day.
- **Unclear order result:** built as in [`user-flows.md`](user-flows.md#order-creation-table-and-unclear-results). A Retry answered with `409 INSUFFICIENT_STOCK` or `422 MENU_ITEM_UNAVAILABLE` shows the rejection and unlocks the draft ([PR #248](https://github.com/seng321-7th-team/PantryChef/pull/248)), which closes the difference recorded before. **Remaining difference** (closed by #256, see 10.6): `422 IDEMPOTENCY_KEY_REUSED` on a Retry keeps the draft locked and isn't yet shown as "an order exists". No frame shows these states.
- **Portions on New order (built, [`deeede2`](https://github.com/seng321-7th-team/PantryChef/commit/deeede2c2982daa9e32e1f13f6b2f89091054e7e)):** the frames show fixed portions; the application reads the menu again after a created order (also the replay), after `409 INSUFFICIENT_STOCK` and after `422 MENU_ITEM_UNAVAILABLE`, and shows a warning with Refresh if that read fails. It doesn't read it after an unclear result, and doesn't poll.
- **Manager order list (approved on 11 Dec; built, [`dbab6ae`](https://github.com/seng321-7th-team/PantryChef/commit/dbab6ae4fac8803fab2e7d9c3be5768a8df39653)):** Pending and Preparing orders from every date, and Ready and Cancelled orders created during the current Europe/Istanbul day ([decision](https://github.com/seng321-7th-team/PantryChef/issues/135#issuecomment-7617352883)), newest first. The panel is titled "Active & today's orders"; `scr-05a` shows "Today's orders". Known limit: the list pages by offset, so if an order changes status between two page loads, a row may be missing until the next refresh (the list refreshes every 20 s).
- **Waiter cancel (built, [`f21a210`](https://github.com/seng321-7th-team/PantryChef/commit/f21a210dced947ac03127645f01061450046cb01)):** the late cancel opens from My open orders, not from the Orders screen of `scr-05f`; the `403` shows as a message above the list, not as the banner of `scr-05c`; the row of a waiter without the permission says "Ask a manager to cancel". Mock mode offers no cancel, and the waiter's Orders screen is still the sample list.
- **Not in the frames:** the items marked "No frame" in 10.1.
- **In the frames, not on `develop`:** the waiter's Orders screen in http mode, Reservations and the history filters.

### 10.4 Related review and demo

- **S3-04 consistency review** ([#153](https://github.com/seng321-7th-team/PantryChef/issues/153)): [preliminary report](https://github.com/seng321-7th-team/PantryChef/blob/eb6ec1c3f970abeb1a9fec946c97980d0d39ad35/docs/ui-ux/sprint3-ui-user-story-review.md) in [PR #207](https://github.com/seng321-7th-team/PantryChef/pull/207), which is a **draft** and not on `develop`. It reviewed `5bd070a` in mock mode, so its implementation findings are older than this section. Its finding F11 and the acceptance review's PO-F03 (stale portions on New order) are fixed by [PR #248](https://github.com/seng321-7th-team/PantryChef/pull/248); the reports predate that fix and are not final ([PR #207](https://github.com/seng321-7th-team/PantryChef/pull/207) and [PR #225](https://github.com/seng321-7th-team/PantryChef/pull/225) are drafts). [PR #207](https://github.com/seng321-7th-team/PantryChef/pull/207) later added live checks in [Section 18](https://github.com/seng321-7th-team/PantryChef/blob/dd40de5f22e2277bfcf84d7b7081793b9fcd3292/docs/ui-ux/sprint3-ui-user-story-review.md#18-live-integrated-ui-consistency-verification) on `develop` `f3b8783` (selected scenarios only; F09 and F10 blocked and F11 open on that revision; no final approval claimed); they are subsequent live verification, not tests run by PR #243.
- **Subsequent live verification of 12 Dec 2026 on `deeede2`** (report on [#182](https://github.com/seng321-7th-team/PantryChef/issues/182#issuecomment-7653933545), not run by PR #243): the New order menu refresh, the unlock of a Retry answered with `409 INSUFFICIENT_STOCK` or `422 MENU_ITEM_UNAVAILABLE`, and paging beyond 50 orders on the manager's list passed on a real PostgreSQL, API and browser stack. The report lists what was not run; the evidence is summarized in [`user-flows.md`](user-flows.md#evidence).
- **S3-11 demo** ([#150](https://github.com/seng321-7th-team/PantryChef/issues/150)): [`../sprint3-demo-scenario.md`](../sprint3-demo-scenario.md) covers sign-in, opening stock (Adjust stock), order creation, the kitchen board and stock history on the running application. Its section 8.6 records a run of 10 Dec at `538c72e`.

### 10.5 Figma baseline and pending pull requests

**Product owner decision, 11 Dec** ([#183 comment](https://github.com/seng321-7th-team/PantryChef/issues/183#issuecomment-7617361858)):

- The existing Figma frames remain the Sprint 2 design reference for Sprint 3. Updating or redrawing them isn't required for MVP acceptance.
- Differences between the prototype and the implemented MVP, and the current flows and states, are documented instead.

So the frames, their links and the 20 Nov export stay as they are, and the screens and states marked "No frame" are documented differences.

Still open:

- [PR #207](https://github.com/seng321-7th-team/PantryChef/pull/207) (the S3-04 report) and [PR #225](https://github.com/seng321-7th-team/PantryChef/pull/225) (the acceptance review) are drafts: link the reports on `develop` once they are merged. Their findings aren't final.

### 10.6 Changes since `deeede2` (#256)

These replace the statements in 10.1 and 10.3 about the waiter's Orders screen and `IDEMPOTENCY_KEY_REUSED`.

- **Waiter's Orders screen:** built and connected in http mode; mock mode keeps the sample list. The panel is titled **"Active & today's orders"** where `scr-05c`, `scr-05g` and `scr-05h` say **"Today's orders"**: it also shows Pending and Preparing orders from earlier days, so an open order isn't hidden. Ready and Cancelled orders are those created during the current Europe/Istanbul day.
- **Columns and actions:** the created date and time is shown in addition to the frame's columns. A waiter without `ORDER_LATE_CANCEL` sees "Ask a manager to cancel" instead of a disabled button; a `403` answer shows as a message inside the panel, not as the banner of `scr-05c`. The "Preview as" switch isn't built.
- **`422 IDEMPOTENCY_KEY_REUSED` on New order:** shown as "An order already exists for this send", with a link to Orders. No frame shows it.

### 10.7 Changes since `deeede2` (#258)

These replace the statements in 10.1 and 10.3 about Staff permissions. The scope is the Final decision of #265 and API 0.5.0.

- **Screen:** connected in http mode and listed in the manager menu; mock mode keeps the sample screen of `scr-08a`.
- **Beyond the frame:** `scr-08a` draws active waiters and the late-cancel toggle only. The screen lists every account with role and status filters and paging, and activates or deactivates accounts after a confirmation. No frame shows these.
- **One account:** Manage opens a dialog instead of the panel under the table. As in the frame, a changed toggle shows an unsaved-change message before it is saved; the button that drops the change is "Undo".
- **Not offered:** creating or deleting accounts, changing names, roles or passwords, and deactivating your own account.
