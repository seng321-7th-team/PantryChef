# PantryChef – Architecture–SRS–OpenAPI Consistency Review

| Field | Value |
|---|---|
| Task | S2-17 Architecture–SRS–OpenAPI Consistency Review |
| Owner | Ayşe Dural – Lead Software Architect and Technical Lead |
| Reviewer | Burcu Ücük (Sprint 2 final task table v2.0) |
| Date | 2026-11-18, statuses updated twice on 2026-11-20 |
| Status | Approved by Burcu – CR-01, CR-03, CR-04, CR-05 and CR-07 resolved; CR-02 and CR-06 tracked with owners |

This record compares the Sprint 2 requirements (SRS, functional and non-functional requirements,
refined backlog) with the API contract and the architecture deliverables (C4, UML, ER, ADR, database
schema). It lists what agrees, what conflicts, what was resolved during the sprint and who has to
decide the open points. It does not change any requirement; changes are made by the document owners.

## 1. Sources

The review was first made on 2026-11-18, when none of the Sprint 2 sources was merged. On
2026-11-20 the finding statuses were checked again against `develop` `31ebb19` and the open PRs below;
later the same day against `develop` `6419c1d`.

| Source | Owner | Pull request | Commit reviewed (18 Nov) | State at the second check |
|---|---|---|---|---|
| SRS `docs/srs.md` (S2-01) | Burcu | #54 | `0ad80b3` | Merged (`31ebb19`); FR-14 clarified in #89 (`864b614`) |
| Functional and non-functional requirements (S2-03) | Burcu | #51 | `fc70b81` | Merged (`45ae024`) |
| Refined product backlog (S2-02) | Burcu | #55 | `ec1911a` | Merged (`e197628`) |
| System Vision, Sprint 1 backlog, meeting notes | Burcu, Bilgesu | merged | `develop` `0c3e244` | Unchanged |
| OpenAPI v0.2.0, C4, UML and ER diagrams (S2-12 to S2-14, S2-34, S2-35) | Ayşe | #62 | `dbb06be` | Merged (`1daf380`) |
| Architecture decision records (S2-16) | Ayşe | #64 | `e304bbf` | Merged (`3688747`); status update in #87 |
| Database schema (S2-15) | Ayşe | #66 | `c691206` | Open at `8c6949a`, waiting for approval; merged later the same day (`93dbbe0`, checked in S3-14, section 8) |
| UI design ↔ user story review (S2-31) | Tuğçe | #50 | `e81b764` |
| Infrastructure and deployment requirements (S2-23) | Emre | #36 | `b112c9e` |

## 2. Summary

| Result | Count |
|---|---|
| Rules that agree across all sources | 13 (section 3) |
| Findings | 7 (section 4): 5 resolved (CR-01, CR-03, CR-04, CR-05, CR-07), 2 partly resolved with an owner and a next step (CR-02, CR-06) |
| Questions resolved during Sprint 2 | 8 (section 5) |

The order lifecycle, the stock model, cancellation rules, recipe versioning and idempotency agree
everywhere. The one real conflict, how the opening stock of a new ingredient is entered (CR-01), is
resolved and confirmed by Burcu. The open findings do not block Sprint 2: they are documentation
follow-ups with an owner each.

## 3. What agrees

| # | Rule | SRS / requirements | API v0.2.0 | Architecture |
|---|---|---|---|---|
| 1 | Lifecycle `Pending → Preparing → Ready`, or `Cancelled`; no `Delivered` | SRS §3.1, §2.3, BR-01 | `OrderStatus`, `updateOrderStatus` | UML State, ADR-006 |
| 2 | `Available = Physical − Reserved`, never negative | SRS §3.2, FR-03, NFR-04 | `InventoryItem.available` | ER `inventory` checks, schema §6 |
| 3 | Order is accepted only if every ingredient is available; otherwise nothing changes | FR-07, NFR-03 | `createOrder`, `409 INSUFFICIENT_STOCK` | UML Sequence, ADR-004 |
| 4 | Pending reserves and does not touch physical stock | BR-04, FR-07 | `createOrder` | ADR-004, schema §7 |
| 5 | Preparing consumes reservations and deducts stock exactly once, atomically | FR-09, BR-05, NFR-05 | `updateOrderStatus` (`PREPARING`) | UML Sequence and State, ADR-004, `uq_stock_movements_one_consume` |
| 6 | Ready changes no stock | FR-10, BR-06 | `updateOrderStatus` (`READY`) | UML State, ADR-004 |
| 7 | Pending cancellation by Waiter or Manager releases reservations | FR-11, BR-07 | `updateOrderStatus` (`CANCELLED`) | UML State, ADR-006 |
| 8 | Late cancellation by Manager or permitted Waiter, reason required, no stock restore, audited | FR-12, BR-08, BR-09 | `ORDER_LATE_CANCEL`, `Cancellation`, `ORDER_LATE_CANCELLED` | UML Use Case and State, ADR-006, `orders` checks |
| 9 | Orders are created by Waiters | SRS §2.1, FR-06, US-06 | `createOrder` roles: WAITER | UML Use Case and State, ADR-006 |
| 10 | Each order keeps its recipe version | SRS §3.3, FR-05 | `OrderItem.recipeVersion` | UML Class, ER, ADR-007 |
| 11 | Duplicate submissions create no duplicate effects | FR-07, NFR-05, BR-11 | `Idempotency-Key` | ADR-005, `idempotency_records` |
| 12 | Ingredients are deactivated, not deleted; history stays valid | FR-02, US-02 AC 8 (AC 6 before the backlog refinement; corrected in S3-14, CR3-16) | `deactivateIngredient`, `Ingredient.active` | ER, ADR-008, schema |
| 13 | Low stock when `available <= threshold`; no automatic purchase orders | FR-14 | `listLowStockAlerts` | — |

## 4. Findings

| ID | Priority | Finding | Owner / decides | Status |
|---|---|---|---|---|
| CR-01 | High | Initial stock at ingredient creation | Burcu decides; Ayşe updates | Resolved – confirmed by Burcu on PR #68; SRS FR-02 (#54) and US-02 AC 2–4 (#55) merged |
| CR-02 | Medium | Three different FR numbering schemes | Burcu; Ayşe and Tuğçe update | Partly resolved – SRS and requirements merged; UI review renumbered in #50; `api/README.md` §4.1 left |
| CR-03 | Low | Low-stock alerts for inactive ingredients not stated in the SRS | Burcu | Resolved – FR-14 updated in #89 (`864b614`) |
| CR-04 | Low | No UI action for ingredient deactivation | Tuğçe | Resolved (Figma frames in PR #71) |
| CR-05 | Low | C4 Context omits Customer and Supplier | Ayşe; Emre reviews | Resolved (PR #62, `cb634c3`) |
| CR-06 | Low | ADR statuses wait for confirmation of D-01 to D-11 | Bilgesu, team | Partly resolved – ADR-006 and ADR-008 Accepted in #87; ADR-004 and ADR-007 wait for D-01 to D-11 |
| CR-07 | Process | Two open PRs each for S2-01 and S2-02 | Burcu, Bilgesu | Resolved – #54 and #55 merged; #45 and #47 closed |

Update 2026-12-10: ADR-004 and ADR-007 are now Accepted (see architecture-decisions.md).

### CR-01 – Initial stock at ingredient creation (High)

| Source | Rule |
|---|---|
| SRS FR-02 (PR #54) | "Upon creation, its physical stock shall be initialized to zero. Initial stock shall be recorded through a separate authorized inventory adjustment." |
| Refined backlog US-02 AC 1 (PR #55) | Ingredient is created with name, unit and threshold; initial stock is recorded separately through an adjustment. |
| Figma 04d, UI review F-05 / D-5 (PR #50) | No quantity field; "Starts with 0 on hand. Add stock with an adjustment (reason: Initial stock)." |
| API v0.2.0 (PR #62) | `POST /ingredients` accepts an optional `initialQuantity`, booked as an `ADJUSTMENT` / `INITIAL_STOCK` movement. |
| ADR-009 (PR #64), schema §7 (PR #66) | Follow the API v0.2.0 rule. |

**Why it happened.** PR #62 resolved the gap between the Sprint 1 backlog on `develop` (quantity entered
at creation) and the Sprint 1 API (separate adjustment) by adding `initialQuantity`. The refined
requirements, written in parallel, resolved the same gap the other way.

**Recommendation.** Follow the requirements baseline, because SRS, refined backlog and Figma already
agree: remove `initialQuantity` from PR #62, mark ADR-009 as rejected in PR #64 and update schema §7 in
PR #66. Ingredient creation then starts with `on_hand = 0`, and the opening stock is entered with
`POST /inventory/adjustments` and reason `INITIAL_STOCK`, which the Sprint 1 API already supported. If
Burcu instead wants the quantity at creation, FR-02, US-02 AC 1 and Figma 04d must change.

**Applied (18 Nov).** The recommendation is applied so the three PRs no longer conflict with the
requirements: `initialQuantity` removed from the API in PR #62 (`866122e`), ADR-009 marked Rejected in
PR #64 (`07fd074`), and schema §7 updated in PR #66 (`5475872`). The user flows in PR #70 and the Figma
frames in PR #71 follow the same rule.

**Resolved (20 Nov).** Evidence:

| Check | Evidence |
|---|---|
| Requirements owner confirms the rule | Burcu's review comment on PR #68: new ingredients start with `onHand = 0`; opening stock is a separate `INITIAL_STOCK` adjustment |
| SRS | FR-02 on `develop` (`31ebb19`, PR #54): physical stock is initialized to zero and initial stock is recorded through a separate authorized inventory adjustment |
| Product backlog | US-02 in PR #55 (`6f189d7`): AC 2 `onHand = 0` and `reserved = 0`; AC 3 opening stock through an `INITIAL_STOCK` adjustment; AC 4 the adjustment records actor, timestamp and reason. Part of the backlog once #55 is merged |
| API | `develop` `1daf380` (PR #62): no `initialQuantity`; `INITIAL_STOCK` adjustment reason; `api/README.md` A-8 |
| ADR and schema | ADR-009 Rejected on `develop` (`3688747`); schema §7 in PR #66 |

### CR-02 – Three different FR numbering schemes (Medium)

| Document | Numbering | Example |
|---|---|---|
| System Vision §13 (`develop`), used by `api/README.md` §4.1 | FR-01 to FR-20 | FR-12 = managers maintain ingredients and recipes |
| SRS (PR #54) and requirements (PR #51) | FR-01 to FR-14 | FR-12 = exceptional cancellation |
| UI review §2a (PR #50), based on the older SRS draft PR #45 | FR-001 to FR-027 | FR-012 = create order |

The same identifier points to different requirements, so traceability tables can silently be wrong.
**Recommendation:** treat the SRS numbering (FR-01 to FR-14) as the Sprint 2 baseline. After the SRS is
merged, Ayşe updates `api/README.md` §4.1, Tuğçe updates the UI review §2a, and the System Vision list
is marked as the Sprint 1 numbering.

**Status (20 Nov).** The SRS is merged with FR-01 to FR-14 (`31ebb19`), and PR #51 uses the same
numbers, so the baseline is set. Still to do:

| Document | Owner | Action | When |
|---|---|---|---|
| `api/README.md` §4.1 (still System Vision FR-01 to FR-20) | Ayşe | Re-map the table to SRS FR-01 to FR-14 | Sprint 3, first API PR |
| UI review §2a (FR-001 to FR-027) | Tuğçe | Use SRS FR-01 to FR-14 | Done in PR #50 (`a4ed397`): SRS numbers are primary, FR-001 to FR-027 kept only in §2b as history |
| System Vision §13 | Burcu | Add a note that FR-01 to FR-20 is the Sprint 1 numbering | With the next System Vision change |

### CR-03 – Low-stock alerts for inactive ingredients (Low)

API v0.2.0 does not raise low-stock alerts for inactive ingredients (`listLowStockAlerts`,
`InventoryItem.lowStock`). SRS FR-14 does not mention deactivated ingredients. Not a conflict, but the
rule exists only in the API. **Recommendation:** add one sentence to FR-14 or FR-02.

**Status (20 Nov).** Still open: FR-14 on `develop` (`31ebb19`) and in PR #51 has no rule for
deactivated ingredients. Proposed sentence for Burcu, to add to FR-14: "Deactivated ingredients shall
not raise low-stock alerts." The API already behaves this way, so no other document changes.

**Resolved (20 Nov, second check).** Burcu added exactly this sentence to FR-14 in PR #89, merged as `864b614`. SRS,
API and the QA traceability matrix (PR #82, D-08) now agree.

### CR-04 – No UI action for ingredient deactivation (Low)

The API side of UI review F-02 / D-2 is resolved (section 5, R-01). Figma 04a–04d had no deactivate or
reactivate action. **Resolved:** frames `scr-04g` (edit ingredient), `scr-04h` (deactivate confirmation)
and `scr-04i` (inactive ingredient with Reactivate) in PR #71 add both actions; the user flow is U6 in
PR #70.

### CR-05 – C4 Context omits Customer and Supplier (Low)

System Vision §6.1 and SRS §2.1 name Customer and Supplier as external stakeholders. The C4 Context
diagram (PR #62) showed only the three staff roles. **Resolved:** the C4 Context page now has a note that
Customer and Supplier only deal with restaurant staff and have no access to PantryChef (PR #62,
`cb634c3`, following Emre's review).

### CR-06 – ADR statuses wait for decision confirmation (Low)

ADR-004 and ADR-007 rely on D-02 to D-07 and D-11, which `docs/sprint1-meeting-notes.md` still lists as
"pending confirmation", although the SRS treats them as mandatory business rules (BR-01 to BR-12).
**Recommendation:** record the team confirmation in the meeting notes; the ADRs then move to Accepted.

**Status (20 Nov).** Checked against `develop`:

| ADR | Status on `develop` (`3688747`) | After PR #87 | Waits for |
|---|---|---|---|
| ADR-006 Roles, permissions and late cancellation | Accepted for the cancellation policy (D-12) | Accepted | — |
| ADR-008 No hard deletes for referenced data | Proposed (part of PR #62) | Accepted (PR #62 merged as `1daf380`) | — |
| ADR-009 Initial stock entered at ingredient creation | Rejected (CR-01) | Rejected | — |
| ADR-004 Stock reservation and exactly-once consumption | Proposed (D-02 to D-06, D-11) | Proposed | D-02 to D-06 and D-11 confirmed |
| ADR-007 Immutable recipe versions and order snapshots | Proposed (D-07) | Proposed | D-07 confirmed |

`docs/sprint1-meeting-notes.md` §6 still lists D-01 to D-11 as "Pending confirmation". When Bilgesu
records the team confirmation, Ayşe changes ADR-004 and ADR-007 to Accepted.

### CR-07 – Two open PRs each for S2-01 and S2-02 (Process)

PR #45 and PR #54 both add the SRS; PR #47 and PR #55 both refine the backlog. The UI review read the
older SRS (PR #45), which explains its different FR numbers (CR-02). **Recommendation:** close the
superseded PRs (#45, #47) so that reviews use one version.

**Status (20 Nov).**

| Task | Current PR | Superseded PR | Action |
|---|---|---|---|
| S2-01 SRS | #54 – merged (`31ebb19`) | #45 – still open | Close #45 as superseded by #54 |
| S2-02 Backlog | #55 – open, has the CR-01 and Waiter-only changes | #47 – still open, without them | Merge #55 after its review; close #47 as superseded by #55 |

Order: close #45 now; finish the review of #55 and merge it; then close #47. Burcu owns both PRs;
Bilgesu tracks them on the task board.

**Resolved (20 Nov, second check).** #55 is merged (`e197628`), and #45 and #47 are closed. Each Sprint 2 task now
has one requirements document on `develop`.

## 5. Resolved during Sprint 2

| ID | Question | Raised in | Resolved by |
|---|---|---|---|
| R-01 | Ingredient "delete if unused" vs "deactivate" | UI review F-02 / D-2, US-02 AC 6 | PR #62: soft delete, `Ingredient.active`, MANAGER only |
| R-02 | May managers create orders? | UI review O-04 | PR #62: `createOrder` is WAITER only, matching SRS FR-06 and US-06; UML updated |
| R-03 | Where are status history and cancellation data stored? Is there a `cancellation_audit` table? | UI review C-01 / D-7 | PR #66: `order_status_history` table, cancellation columns on `orders`, `audit_logs`; no `cancellation_audit` table |
| R-04 | Kitchen board refresh | UI review O-01 / D-8 | ADR-010 (PR #64), infrastructure requirements (PR #36): polling every 15–30 s |
| R-05 | No ADR document exists | UI review §5 | PR #64 (ADR-001 to ADR-011) |
| R-06 | Recipe versioning details (SRS open question 3) | SRS §8 | API: `OrderItem.recipeVersion`, `GET /recipes/{menuItemId}/versions`; ADR-007; schema |
| R-07 | Idempotency replay and mismatched body (SRS open question 4) | SRS §3.3, §8 | API: key required on `POST /orders`, optional on status changes; same key and body replays with `Idempotent-Replayed: true`; different body returns `422 IDEMPOTENCY_KEY_REUSED`; ADR-005 |
| R-08 | Recipes must not reference unavailable ingredients | Backlog US-05 AC 4 | PR #62: `422 INGREDIENT_INACTIVE` |

## 6. SRS open questions (§8) from the architecture side

| SRS question | Status |
|---|---|
| 1. Performance targets (20 users, p95 2 s / 3 s) | Open. Architecturally feasible (ADR-002, ADR-004), but only measurable once the backend exists; Beyzanur and Emre to agree the test environment (S2-19, S2-25). |
| 2. Are all `/users` operations needed? | Resolved by S3-01 (#124, option A): not in the Sprint 3 MVP. The operations stay in the contract with `x-mvp-scope: final`; accounts and `ORDER_LATE_CANCEL` come from seed data (section 8, CR3-09). |
| 3. Recipe versioning | Resolved (R-06). |
| 4. Idempotency behaviour | Resolved (R-07). |
| 5–7. UI validation, testing, document status | Not architecture questions; no change. |

## 7. Next steps and re-review

| # | Action | Owner | Finding | Status (second check) |
|---|---|---|---|---|
| 1 | Close #45; merge #55 after review; close #47 | Burcu, Bilgesu | CR-07 | Done |
| 2 | Add the inactive-ingredient sentence to FR-14 | Burcu | CR-03 | Done (#89) |
| 3 | Record team confirmation of D-01 to D-11 in the meeting notes | Bilgesu, team | CR-06 | Open |
| 4 | Change ADR-004 and ADR-007 to Accepted after step 3 | Ayşe | CR-06 | Waits for step 3 |
| 5 | Re-map `api/README.md` §4.1 and the UI review §2a to SRS FR-01 to FR-14 | Ayşe, Tuğçe | CR-02 | UI review done (#50); `api/README.md` open |
| 6 | Repeat this review against `develop` now that #51 and #55 are merged | Ayşe; Burcu reviews | All | Open, before the Sprint 2 submission |

Each fix is recorded here with its PR number when it is made.

## 8. Sprint 3 review – S3-14, phases 1 and 2 (Issue #142)

| Field | Value |
|---|---|
| Task | S3-14 Architecture–SRS–OpenAPI Consistency Review |
| Reviewer | Burcu Ücük |
| Baseline | `develop` `bbc5579`; API contract v0.2.1 |
| Branch | `feature/142-openapi-consistency` (phase 1: `a85e74e`) |
| Result | API contract v0.3.0 (released once, at the end of phase 2; phase 3 completes it before #158 is merged, without a new version) |
| Phase 1 (2026-12-01) | Findings CR3-01 to CR3-26; every fix that did not depend on the S3-01 decision |
| Phase 2 (2026-12-02) | S3-01 decisions (#124), the validation status rule (#149), name trimming (#135), the `createdBy` filter (#156), version bump and change log; statuses of all findings re-checked |
| Phase 3 (2026-12-02) | Burcu's interim review of #158: CR3-17 decision recorded, CR3-25b proposal, CR3-04, CR3-11 and CR3-19 after #130 (`cfa12aa`), new finding CR3-32 (Emre, #173 review), cross-document check |
| Phase 4 (2026-12-03) | Tuğçe's questions on #158 for S3-32 (#177): which responses to a retried `POST /orders` settle earlier attempts, and when key retention starts (CR3-33); `INTERNAL_ERROR` wording (CR3-34); CR3-25b decided (Burcu, confirmed by Emre for #162) |

### 8.1 Sources and checks

All documents of section 1 were read again on `develop`, together with the System Vision, the
state diagram `uml/PantryChef_UML-3-state.png` and the open questions from the S3-39 backend
skeleton (PR #149). Checked topics: status transitions and error codes, roles and
`ORDER_LATE_CANCEL`, idempotency, stock effects (reserve, consume, release), ingredient soft delete
and `INITIAL_STOCK`, FR traceability, NFRs reflected in the contract, `ErrorCode` gaps, and whether
every example matches its schema.

Examples were checked with Redocly 2.64.1 and the rules `no-invalid-media-type-examples`,
`no-invalid-schema-examples` and `no-invalid-parameter-examples` set to `error` with
`allowAdditionalProperties: false` (stricter than the default). Result before and after the fixes:
0 errors, 0 warnings.

The lifecycle, the stock model, Pending and late cancellation, recipe versioning and the
idempotency replay rules still agree across SRS, ADR-004 to ADR-006, the schema, the state diagram
and the contract (section 3).

**Phase 2 sources.** Decisions recorded as issue comments:

| Issue | Decision | Decided by | Findings |
|---|---|---|---|
| #124 (S3-01) | Question 1: option A, login only (`POST /auth/login`, `GET /auth/me`); accounts and `ORDER_LATE_CANCEL` from seed data (S3-11). Question 2: every authenticated `WAITER` creates orders; CHEF and MANAGER cannot; no separate permission | Burcu, 2026-12-01 | CR3-07, CR3-09 |
| #149 (S3-39) | Body DTO errors `422 VALIDATION_FAILED` with `errors[]`; query and path errors `400 VALIDATION_FAILED` with `errors[]`; malformed JSON and a missing `Idempotency-Key` `400 BAD_REQUEST` | Ayşe | CR3-27 |
| #135 | Ingredient and menu item names are trimmed on the server; length and ingredient uniqueness use the trimmed name; spaces-only → `422`; responses return the trimmed name | Ayşe | CR3-28 |
| #156 | Optional `createdBy` (uuid) on `GET /orders`, combinable with `status`, `from`, `to` | Ayşe | CR3-29 |
| #120, #140, #125 | Audit helper, module interfaces and read-endpoint owners; `USER` / `USER_PERMISSIONS_CHANGED` have no writer in the MVP (#120); no other contract change | Ayşe, Emre | CR3-09 |
| #119, #140 | Empty recipe `lines` and a repeated `ingredientId` → `422 VALIDATION_FAILED` with `errors[]`; `availablePortions` is `0` for an archived menu item (proposed by Emre in #119, confirmed by Ayşe for S3-14); menu item names are not unique (#140) | Emre, Ayşe | CR3-31 |
| S3-14 review | An `Idempotency-Key` outside 8–64 characters → `400 VALIDATION_FAILED` with `errors[]` (`field`: `Idempotency-Key`) | Ayşe | CR3-30 |

Burcu's documents were checked read-only against the open PRs: #130 (SRS and requirements,
head `6837c31`) and #128 (backlog, head `2b3eed5`), both open on 2026-12-02.

**Phase 3 sources.**

| Source | Decision or note | By | Findings |
|---|---|---|---|
| #158 comment (2026-12-02) | Ingredient names are trimmed and compared case-insensitively; no uniqueness for menu item names | Burcu | CR3-17 |
| #158 comment (2026-12-02) | "Exactly once" in requirements FR-02 AC 4 means that a retried `INITIAL_STOCK` must not increase stock twice; asks whether a key required for `INITIAL_STOCK` and optional for other reasons is feasible | Burcu | CR3-25b |
| #173 review (2026-12-02) | "Nothing was committed" in `SERVICE_UNAVAILABLE` is not true when the connection drops while `COMMIT` runs | Emre | CR3-32 |
| #158 comment (2026-12-02) | For a retry of `POST /orders` by the same user with the same body and key: which error responses guarantee that no order was created; the minimum key retention and when it starts | Tuğçe | CR3-33 |
| #158 comment (2026-12-03) | CR3-25b decision: at most one successful `INITIAL_STOCK` per ingredient; a second one returns `409 DUPLICATE_RESOURCE` without changing stock, also for concurrent requests and retries with a different request identity; corrections use `PHYSICAL_COUNT_CORRECTION` | Burcu | CR3-25b |
| #158 comment (2026-12-03) | CR3-25b fits #162 (`ecb8c1b`): checked under the stock row lock; PostgreSQL tests for a second request and two parallel requests | Emre | CR3-25b |
| #130 at `cfa12aa` | SRS, requirements and System Vision corrections; approved by Ayşe on 2026-12-02 | Burcu | CR3-04, CR3-11, CR3-19 |

In phase 3 the SRS and the requirements document were read again at #130 head `cfa12aa` (still
open, draft) and the backlog at #128 head `2b3eed5`: none of them contradicts CR3-17, CR3-25b or
CR3-32. They do not mention ingredient name uniqueness, and FR-02 AC 4 ("changes physical stock
exactly once") holds under the CR3-25b proposal.

### 8.2 Findings

Owner of each file: `api/` and this document – Ayşe (fixed in this task); SRS, requirements and
backlog – Burcu (reported only); `database-schema.md` and the ADRs – Ayşe, in S3-15 and S3-19.

Status values: **Fixed** (in this task, contract v0.3.0); **Handled in #… (pending merge)** (the
owner's open PR already contains the fix); **Open – raised in the #130 review** (not fixed
in the owner's PR; raised in its review,
[review 6148052515](https://github.com/seng321-7th-team/PantryChef/pull/130#pullrequestreview-6148052515)); **Waiting for Burcu** (decision needed); **Follow-up: <person>**
(code or another document, outside this task). Phase 3 adds **Fixed in #130** (the owner's fix,
approved in review; #130 is not merged yet), **Decided** (decision recorded, contract updated)
and **Proposed** (in the contract, waiting for confirmation before #158 is merged).

| ID | Finding | Decision / fix | Status |
|---|---|---|---|
| CR3-01 | `GET /health` returns 429 with a Problem body, but `ErrorCode` has no code for 429; none for 413 or 415 either | `RATE_LIMITED`, `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`; shared `TooManyRequests`, `PayloadTooLarge`, `UnsupportedMediaType` responses; 413 and 415 on every operation with a request body | Fixed |
| CR3-02 | No code for `400` (malformed JSON, missing `Idempotency-Key`) and none for other undefined 4xx | `BAD_REQUEST` (400), `CLIENT_ERROR` (any other 4xx); `ErrorCode` documents the status of each general code | Fixed |
| CR3-03 | Error precedence of `PATCH /orders/{orderId}/status` undefined (for example CHEF cancelling a cancelled order: 403 or 409?) | Order written in the operation and in `api/README.md` §3: 401 → 400/422 → 404 → 403 `FORBIDDEN` → 409 → 403 `LATE_CANCEL_NOT_PERMITTED` → 422 `CANCELLATION_REASON_REQUIRED` | Fixed |
| CR3-04 | SRS §3.2 and scenario 4, requirements FR-09 and scenario 4, System Vision BR-04 say reservations are "released" at preparation start; the contract, ADR-004 and US-09 say `CONSUMED` (`RELEASED` is only for Pending cancellation) | Replace "release" with "consume (`CONSUMED`)" | Fixed in #130 (`cfa12aa`), approved on 2026-12-02 |
| CR3-05 | Schema §7 writes an `ORDER_CANCELLED` audit entry on Pending cancellation; the contract mentioned audit only for late cancellation | Contract and README state the `ORDER_CANCELLED` entry | Fixed |
| CR3-06 | `GET /orders` accepts one `status`; the kitchen board needs `PENDING` and `PREPARING` (FR-08) | `status` is an array (`style: form`, `explode: true`); a single value works as before | Fixed; Follow-up: Ayşe (ADR-010 text) – done in S3-19 (#148) |
| CR3-07 | SRS FR-06 "only authorized Waiters" vs requirements FR-06 (no sentence excluding Managers and Chefs); role or permission is unclear | #124 question 2: the `WAITER` role, no separate permission. `createOrder` says so (CHEF and MANAGER → `403 FORBIDDEN`); README §4.1 FR-06 filled in | Fixed (contract); both requirements documents: Handled in #130 (pending merge) |
| CR3-08 | Backlog §12.1 says the contract allows `WAITER, MANAGER` on `POST /orders`; WAITER-only since v0.2.0 (PR #62) | Close the item as resolved | Handled in #128 (pending merge): the item is removed from §12.1 (backlog file, not part of #130) |
| CR3-09 | `/users` operations, `User*` schemas, `USER_PERMISSIONS_CHANGED`, `entityType: USER`, SRS §5.2 and §8 question 2, section 6 question 2 above, ADR-002 and ADR-006, Figma `scr-08a` | #124 option A. Nothing is deleted: `/users`, `/users/{userId}`, `UserCreate` and `UserUpdate` are marked "Not implemented in the Sprint 3 MVP; planned for the Final stage" (operation and tag descriptions, `x-mvp-scope: final`). `USER_PERMISSIONS_CHANGED` and `entityType: USER` stay (also in the database `CHECK`), described as "no writer in the MVP". `User` and `permissions` stay for `GET /auth/me`. README §2 Deletion and A-9 updated; section 6 question 2 closed. The `/users` responses stay as in v0.2.1 until the Final stage | Fixed; SRS §5.2 and §8 question 2: Handled in #130 (pending merge); Follow-up: Ayşe (ADR-002, ADR-006) – done in S3-19 (#148); Bilgesu (seed accounts and permission, S3-11), Tuğçe (no staff screen `scr-08a` in the MVP) |
| CR3-10 | The contract said a repeated key returns "the original response", but ADR-005 stores only successful responses and a rollback removes the claim | "Only `2xx` responses are stored and replayed; after an error the same key is processed again"; scope and 24 hours also on the optional header | Fixed |
| CR3-11 | SRS §3.3 and §8 question 4 still leave key reuse with a different body open; the contract resolved it (`422 IDEMPOTENCY_KEY_REUSED`, R-07) | Reference the code and close question 4 | Fixed in #130 (`cfa12aa`), approved on 2026-12-02 |
| CR3-12 | `StockMovement.quantity` said CONSUME changes only `onHand`; sign rules and "reason only for `ADJUSTMENT`" existed only in the schema | Sign and effect per movement type; `quantity` is non-zero; `reason` and `note` described | Fixed |
| CR3-13 | Requirements FR-02 AC 2 wants an opening quantity at creation rejected, but unknown fields were silently ignored | `additionalProperties: false` on every request body schema except `UserCreate`/`UserUpdate` (CR3-09); unknown field → `422 VALIDATION_FAILED`; `POST /auth/login` lists `422` | Fixed; Follow-up: Ayşe (`forbidNonWhitelisted`, S3-40 #144), Tuğçe (#140) |
| CR3-14 | Requirements FR-14 lacks the CR-03 sentence on deactivated ingredients (only the SRS has it) | Add the sentence | Handled in #130 (pending merge) |
| CR3-15 | Menu items: the contract read as if "archived" and "inactive" were two states; the schema has one flag; `PUT active:false` skipped the `409 RESOURCE_IN_USE` check of `DELETE` | One concept: archived = `active: false`; `PUT active:false` applies the same rule; `DELETE` stays `204`; no new audit action | Fixed; Follow-up: Tuğçe (#140, lock protocol agreed there) |
| CR3-16 | `api/README.md` A-7, ADR-008 and section 3 #12 cite US-02 AC 6; deactivation is AC 8 since the backlog refinement | README and section 3 corrected | Fixed; Follow-up: Ayşe (ADR-008) – done in S3-19 (#148) |
| CR3-17 | Ingredient name uniqueness: case-sensitive or not (schema §10 open point) | Question for Burcu (8.3); trimming is decided separately (CR3-28). Names are compared after trimming and ignoring letter case, inactive ingredients included (`409 DUPLICATE_RESOURCE`, for example "tomato" when "Tomato" exists); menu item names stay non-unique. `createIngredient` (description and `409` example), `IngredientCreate.name`, `IngredientUpdate.name`, README §2 | Decided by Burcu (#158): trimmed, case-insensitive, ingredients only; contract 0.3.0 updated; database migration follows in an S3-15 follow-up PR |
| CR3-18 | `api/README.md` §4.1 still used the System Vision FR-01 to FR-20 (CR-02) | Re-mapped to SRS FR-01 to FR-14, with a System Vision column; FR-01 and FR-06 filled in after #124 in phase 2 | Fixed (CR-02 `api/README.md` part closed) |
| CR3-19 | System Vision §13 has no note that FR-01 to FR-20 is the Sprint 1 numbering (CR-02) | Add the note | Fixed in #130 (`cfa12aa`), approved on 2026-12-02 |
| CR3-20 | SRS §1.3, §4.2 and §6.2 list NFR-01 to NFR-15; the requirements document has NFR-16/17 and BR-13 | Align the SRS | Handled in #130 (pending merge): §1.3 lists NFR-17, §4.2.7 adds NFR-16/17, §6.1 BR-13, §6.2 maps NFR-16/17 |
| CR3-21 | NFR-17 limits tokens to one hour; `TokenResponse.expiresIn` had no maximum | `maximum: 3600` | Fixed |
| CR3-22 | Contract description still says "Sprint 1 draft"; README status, lint result and counts are outdated | `info.version` 0.3.0; description, README title, status, lint result, counts (§1), code count (§4.3) and change log updated | Fixed |
| CR3-23 | `database-schema.md` says "Draft – pending review" and API v0.2.0; section 1 above showed #66 as open | Section 1 row updated (#66 merged as `93dbbe0`); schema header in S3-15 | Fixed here; Follow-up: Ayşe (schema header, S3-15 #143) |
| CR3-24 | ADR-004 and ADR-007 still Proposed; D-01 to D-11 still "Pending confirmation" (CR-06) | Record the confirmation, then Accepted | Follow-up: Bilgesu, then Ayşe (S3-19) |
| CR3-25 | Requirements FR-02 AC 4: an `INITIAL_STOCK` adjustment changes stock "exactly once"; the contract allowed a negative `INITIAL_STOCK` and has no `Idempotency-Key` on adjustments | Split. CR3-25a: `quantityDelta > 0` for `INITIAL_STOCK` (other reasons may stay negative). CR3-25b: question for Burcu (8.3). Burcu confirmed that a retried `INITIAL_STOCK` must not add stock twice; instead of an `Idempotency-Key`, the contract allows at most one `INITIAL_STOCK` adjustment per ingredient (`createStockAdjustment` description and `409` example, `StockAdjustmentReason`, README §2) | CR3-25a Fixed; Follow-up: Emre (#119). CR3-25b Decided (Burcu, #158, 2026-12-03; Emre confirmed for #162, `ecb8c1b`): at most one `INITIAL_STOCK` per ingredient (`409 DUPLICATE_RESOURCE`), no `Idempotency-Key` (reasons in the #158 discussion). Implementation in S3-37B (#162), database backstop in the S3-15 follow-up migration |
| CR3-26 | No 5xx responses; no code for exhausted deadlock/serialization retries (ADR-004) or an unreachable database | `SERVICE_UNAVAILABLE` (503 with `Retry-After`); shared `InternalError` and `ServiceUnavailable` responses on every operation that reads or writes the database (not `/health`, which has its own 503, and not `/users`, CR3-09) | Fixed; Follow-up: Ayşe (503 mapping, S3-40 #144) |
| CR3-27 | The contract sent every validation error to `422` and wrong parameter types to `400 BAD_REQUEST`; read operations listed no `422`; eight operations with a path parameter (`getIngredient`, `deactivateIngredient`, `getInventoryItem`, `getMenuItem`, `deleteMenuItem`, `getRecipe`, `getOrder`, `getReservation`) listed no `400` (raised in #149) | #149 rule in `BadRequest`, `UnprocessableContent`, `ErrorCode`, `Problem.errors`, `FieldError.field`, the error precedence of `updateOrderStatus` and README §2; `400` added to the eight operations | Fixed; Follow-up: Ayşe (`BAD_REQUEST` for malformed JSON and missing `Idempotency-Key`, S3-40 #144) |
| CR3-28 | `"bulgur "` and `"bulgur"` were two ingredients; trimming, length and uniqueness on the trimmed name were not defined (#135) | `name` in `IngredientCreate`, `IngredientUpdate`, `MenuItemCreate`, `MenuItemUpdate`: trimmed before validation, `pattern: '\S'`, spaces-only → `422`, uniqueness (ingredients only) on the trimmed name, trimmed name returned; README §2 | Fixed; Follow-up: Tuğçe (#140 DTOs) |
| CR3-29 | The waiter's "my open orders" screen (S3-32) had no way to filter by creator (#156) | Optional `createdBy` (uuid) on `GET /orders`, combinable with `status`, `from`, `to`; example in the operation | Fixed; Follow-up: Ayşe (S3-16 #145), Tuğçe (S3-32 #156, mock until then) |
| CR3-30 | A missing `Idempotency-Key` returned `400 BAD_REQUEST`, but a key that is sent and breaks the 8–64 character rule had no defined status | `400 VALIDATION_FAILED` with `errors[]` (`field`: `Idempotency-Key`) in both `Idempotency-Key` parameters, `BadRequest`, `ErrorCode`, `FieldError.field`, the `updateOrderStatus` precedence and README §2 and §3 | Fixed; Follow-up: Ayşe (S3-40 #144) |
| CR3-31 | Menu item and recipe rules discussed in #119 and #140 were not in the contract: an empty `lines` had only `minItems: 1` and a repeated `ingredientId` only "may appear only once", with no error code; `availablePortions` was not `0` for an archived menu item; `POST /menu-items` listed a `409` with no case (menu item names are not unique) and `PUT` used the generic `Conflict` | `RecipeInput.lines`, `createMenuItem` and `replaceRecipe`: `422 VALIDATION_FAILED` with `errors[]` (`lines`, `lines[1].ingredientId`). `MenuItem.availablePortions` and `listMenuItems`: `0` when archived. `409` removed from `POST /menu-items`; on `PUT` it is described as `RESOURCE_IN_USE` only, with no `DUPLICATE_RESOURCE` for menu items; README §2 | Fixed; Follow-up: Emre (`getAvailablePortions`, #119), Tuğçe (#140 DTOs) |
| CR3-32 | `SERVICE_UNAVAILABLE` said that nothing was committed. That is not true when the connection drops while `COMMIT` runs (for example `ECONNRESET`): the transaction may already be committed (Emre, #173 review) | Description (Errors) and `ServiceUnavailable`: not committed when the database is unreachable or the retries are exhausted; unknown result when the connection is lost during the commit; an order request is retried with the same `Idempotency-Key`, other writes read the current state first (for example `GET /inventory`). `INTERNAL_ERROR`: see CR3-34 | Fixed in 0.3.0 |
| CR3-33 | The contract did not say which responses to a retried `POST /orders` show that no order was created, and "kept for 24 hours" had no starting point (Tuğçe, #158, for S3-32 #177) | Description (Duplicate-request protection): the key is claimed before the menu, recipe and stock checks; a replayed or new `201`, `409 INSUFFICIENT_STOCK`, `422 MENU_ITEM_UNAVAILABLE` and `422 IDEMPOTENCY_KEY_REUSED` settle earlier attempts, every other response is inconclusive; attempts that arrive after the retry are not covered. Retention: at least 24 hours from the start of the request that stored the key (`created_at`), also in both `Idempotency-Key` parameters; `createOrder` points to the section | Fixed in 0.3.0; Follow-up: Ayşe (S3-16 #145), Tuğçe (S3-32 #177) |
| CR3-34 | `INTERNAL_ERROR` said "Nothing was committed", which is not true for an error after `COMMIT` (same case as CR3-32) | `InternalError` and the Errors list: the transaction may or may not have been committed; an order is retried with the same key, other writes read the current state first | Fixed in 0.3.0 |

### 8.3 Questions for Burcu

| # | Question | Finding | Status (2026-12-03) |
|---|---|---|---|
| 1 | S3-01 question 1: staff management scope A, B or C (proposal: A) | CR3-09 | Answered in #124: A |
| 2 | S3-01 question 2: does "authorized Waiters" mean the `WAITER` role or a separate permission (proposal: role)? | CR3-07 | Answered in #124: the role |
| 3 | Should ingredient names be unique regardless of case (`UNIQUE (lower(name))`)? Proposal: yes | CR3-17 | Answered by Burcu in #158: yes (trimmed, case-insensitive, ingredients only) |
| 4 | Does "exactly once" in requirements FR-02 AC 4 mean that a retried `INITIAL_STOCK` request must not add stock twice? If yes, `POST /inventory/adjustments` gets an optional `Idempotency-Key` with the `POST /orders` rules (a later contract version) | CR3-25b | Decided in #158 (2026-12-03): one `INITIAL_STOCK` per ingredient, no key; Emre confirmed |
| 5 | Please update the SRS, requirements, backlog and System Vision for CR3-04, CR3-08, CR3-11, CR3-14, CR3-19 and CR3-20 | — | CR3-08 in #128, CR3-14 and CR3-20 in #130; CR3-04, CR3-11 and CR3-19 completed in #130 (`cfa12aa`) after the [#130 review](https://github.com/seng321-7th-team/PantryChef/pull/130#pullrequestreview-6148052515) |

### 8.4 Follow-ups for other owners

| # | Owner | Action | Finding |
|---|---|---|---|
| 1 | Ayşe, in S3-40 (#144) | The exception filter from S3-39 (#149) maps undefined 4xx to `VALIDATION_FAILED`: return `400 BAD_REQUEST` for malformed JSON and a missing `Idempotency-Key`, `CLIENT_ERROR` for other 4xx, and `503 SERVICE_UNAVAILABLE` when the database is unreachable. Add `forbidNonWhitelisted: true` so unknown body fields return `422`. Validate a sent `Idempotency-Key` (8–64 characters → otherwise `400 VALIDATION_FAILED`, `field`: `Idempotency-Key`). (`ContractValidationPipe` already returns body `422` / query and path `400 VALIDATION_FAILED`, #149) | CR3-02, CR3-13, CR3-26, CR3-27, CR3-30 |
| 2 | Emre, S3-37B (#119) | Stock adjustments: reject `INITIAL_STOCK` with `quantityDelta <= 0` (`422 VALIDATION_FAILED`); `GET /inventory` and `GET /ingredients/{ingredientId}/stock` (owner confirmed in #125); `getAvailablePortions` returns `0` for an archived menu item; recipe validation (empty `lines`, repeated `ingredientId` → `422`) | CR3-25a, CR3-31 |
| 3 | Emre, S3-38 (#120) | Audit helper: keep `USER` / `USER_PERMISSIONS_CHANGED` in the types while they are in the contract and the database `CHECK`; no MVP writer | CR3-09 |
| 4 | Tuğçe (#140) | Ingredient and menu item API: unknown request fields → `422`; `PUT /menu-items/{menuItemId}` with `active: false` applies the same `409 RESOURCE_IN_USE` rule as `DELETE`; names trimmed as in #135 (spaces-only → `422`, uniqueness on the trimmed name, trimmed name returned); `POST /menu-items` never returns `409`; empty `recipe.lines` or a repeated `ingredientId` → `422` with `errors[]` | CR3-13, CR3-15, CR3-28, CR3-31 |
| 5 | Tuğçe (S3-32, #156) | "My open orders" with `GET /orders?…&createdBy=<id from /auth/me>`; mock until S3-16 (#145) | CR3-29 |
| 6 | Ayşe, in S3-16 (#145) | `createdBy` filter on `GET /orders` | CR3-29 |
| 7 | Emre (for information) | New error codes do not change the audit or log design | CR3-01, CR3-02 |
| 8 | Ayşe, in S3-15 (#143) | Schema header (status, API version 0.3.0) | CR3-23 |
| 9 | Ayşe, in S3-19 | ADR-008 AC 8 citation; ADR-010 kitchen query with `PENDING` and `PREPARING`; ADR-004 note on `503 SERVICE_UNAVAILABLE` after exhausted retries; ADR-002 and ADR-006 after S3-01 (login only, seed-based permission). Done in S3-19 (#148): ADR-008 cites US-02 AC 8; ADR-010 names the repeated `status` filter; ADR-004 item 6 states the `503` with `Retry-After: 5` after three attempts (`backend/src/database/transaction.ts`); ADR-002 and ADR-006 state the S3-01 scope, and the S3-40 implementation details moved from ADR-006 to ADR-013 | CR3-06, CR3-16, CR3-26, CR3-09 |
| 10 | Bilgesu | Record the confirmation of D-01 to D-11; seed accounts for all three roles and a waiter with `ORDER_LATE_CANCEL` (S3-11) | CR3-24, CR3-09 |
| 11 | Burcu | CR3-17 decided (#158); CR3-04, CR3-11 and CR3-19 fixed in #130 (`cfa12aa`). CR3-25b decided in #158 (2026-12-03), confirmed by Emre | CR3-04, CR3-11, CR3-17, CR3-19, CR3-25b |
| 12 | Emre, S3-37B (#162) | A second `INITIAL_STOCK` for the same ingredient returns `409 DUPLICATE_RESOURCE` and leaves the stock unchanged (checked under the stock row lock the adjustment already takes); unit test; merged in #162 (`cba3bd0`) with PostgreSQL tests | CR3-25b |
| 13 | Tuğçe, S3-37A (#170) | Ingredient name check: trimmed and case-insensitive, inactive ingredients included (`409 DUPLICATE_RESOURCE`); changing only the letter case of an ingredient's own name is not a conflict | CR3-17 |
| 14 | Bilgesu, S3-11 (#150) | On a second seed run, `409 DUPLICATE_RESOURCE` for `INITIAL_STOCK` means the opening stock is already recorded, not a failure | CR3-25b |
| 15 | Beyzanur, S3-22 | PostgreSQL test: of two parallel `INITIAL_STOCK` requests for the same ingredient, only one is recorded | CR3-25b |
| 16 | Ayşe, S3-15 follow-up PR | Migration: `UNIQUE (lower(name))` on `ingredients` instead of `uq_ingredients_name UNIQUE (name)`, and a partial unique index on `stock_movements (ingredient_id)` for `INITIAL_STOCK` adjustments; implemented in #180 (`848682a`): migration `202612031730_ingredient_name_and_initial_stock_indexes` with `uq_ingredients_name_lower` and `uq_stock_movements_one_initial_stock` | CR3-17, CR3-25b |
| 17 | Ayşe, S3-16 (#145) | `POST /orders`: claim the key before the menu, recipe and stock checks (schema §7) so business errors come only after it; the cleanup job deletes only key records whose `created_at` is more than 24 hours before the database's `now()`; tests for a retry after a committed order (replayed) and after `409 INSUFFICIENT_STOCK` (processed again); state the retention start in `database-schema.md` §4. Status: the §4 sentence is done in #180 (`848682a`); the key claim before the checks and the retry tests are merged in #209 (`fd84aac`; `orders-create.integration.spec.ts`); the cleanup job is merged in #213 (`3b604ff`) | CR3-33 |
| 18 | Tuğçe, S3-32 (#177) | Retry with the same key and body; treat only the responses listed under Duplicate-request protection as settled; after `401`, sign in again as the same user; stop retrying after a short client cutoff (for example 10 minutes) and check `GET /orders?createdBy=` | CR3-33 |

### 8.5 Validation

| Check | Phase 1 (v0.2.1 + fixes) | Phase 2 (v0.3.0) | Phase 3 (v0.3.0) | Phase 4 (v0.3.0) |
|---|---|---|---|---|
| `npx --yes @redocly/cli@2.64.1 lint api/openapi.yaml` | 0 errors, 0 warnings | 0 errors, 0 warnings | 0 errors, 0 warnings | 0 errors, 0 warnings |
| `npx --yes @redocly/cli@2.64.1 lint api/openapi.yaml --extends recommended` | 0 errors, 0 warnings | 0 errors, 0 warnings | 0 errors, 0 warnings | 0 errors, 0 warnings |
| Strict example rules (8.1) | 0 errors, 0 warnings | 0 errors, 0 warnings (includes the new `createdBy` parameter example) | 0 errors, 0 warnings; the two new `409 DUPLICATE_RESOURCE` examples are checked (on a temporary copy, an invalid `code` in both and an extra field are rejected) | 0 errors, 0 warnings; no example changed (on a temporary copy, an extra field in the `INSUFFICIENT_STOCK` example is rejected) |
| `INITIAL_STOCK` rule | A negative `INITIAL_STOCK` example is rejected; a negative `WASTE` example is accepted (checked on a temporary copy) | — | — | Unchanged |
| Name rule (CR3-28) | — | A spaces-only ingredient name example is rejected by `pattern: '\S'` (checked on a temporary copy) | — | Unchanged |
| `x-mvp-scope` extension | — | Accepted by both rulesets; `redocly stats`: 23 paths, 33 operations, 52 schemas, 20 parameters, 10 tags, `x-mvp-scope` 5 times (Users tag and 4 operations) | Unchanged | Unchanged |

## Change log

| Version | Date | Author | Change |
|---|---|---|---|
| 0.1 | 2026-11-18 | Ayşe Dural | First consistency review for S2-17 |
| 0.2 | 2026-11-18 | Ayşe Dural | Status column; CR-01 applied, CR-04 and CR-05 resolved |
| 0.3 | 2026-11-20 | Ayşe Dural | Statuses checked against `develop` `31ebb19`: CR-01 resolved with evidence; CR-02, CR-03, CR-06 and CR-07 updated with owners and next steps (requested by Bilgesu on PR #68) |
| 0.4 | 2026-11-20 | Ayşe Dural | Checked against `develop` `6419c1d`: CR-03 resolved (#89), CR-07 resolved (#55 merged, #45 and #47 closed), CR-02 partly resolved (#51 merged, UI review renumbered in #50); action table has a status column |
| 0.5 | 2026-12-01 | Ayşe Dural | S3-14 phase 1 (section 8): findings CR3-01 to CR3-26; #66 merge recorded in section 1; US-02 AC 8 citation in section 3 |
| 0.6 | 2026-12-02 | Ayşe Dural | S3-14 phase 2: decisions #124, #149, #135, #156 (and #120, #140, #125) as sources; CR3-07, CR3-09 and CR3-22 fixed; new findings CR3-27 to CR3-31 (validation status, names, `createdBy`, `Idempotency-Key` format, recipe and menu item rules from #119 and #140); CR3-25 split into 25a and 25b; every status re-checked against PR #130 and #128; section 6 question 2 closed; API contract v0.3.0 |
| 0.7 | 2026-12-02 | Ayşe Dural | S3-14 phase 3: CR3-17 decided, CR3-25b proposed, CR3-04/11/19 fixed via #130, CR3-32 added |
| 0.8 | 2026-12-03 | Ayşe Dural | S3-14 phase 4: CR3-33 (retry outcomes and key retention for `POST /orders`, Tuğçe's questions on #158) and CR3-34 (`INTERNAL_ERROR` wording); CR3-25b decided (Burcu, confirmed by Emre) |
| 0.9 | 2026-12-07 | Ayşe Dural | S3-19 (#148): section 8.4 item 9 done in the ADRs; item 16 implemented in #180 (`848682a`); item 17 status (section 4 sentence done in #180; key claim and retry tests in #209, cleanup in #213, both open) |
| 0.10 | 2026-12-08 | Ayşe Dural | S3-19 (#148) phase 2: section 8.2 follow-ups of CR3-06, CR3-09 and CR3-16 done; section 8.4 item 12 merged in #162 (`cba3bd0`); item 17 cleanup merged in #213 (`3b604ff`), key claim and retry tests merged in #209 (`fd84aac`) |
