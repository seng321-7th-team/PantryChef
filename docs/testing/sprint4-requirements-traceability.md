# PantryChef - Sprint 4 Requirements Traceability Matrix

**Owner:** Burcu Ucuk
**Reviewer:** Bilgesu Nacak
**Related issue:** #267
**Status:** APPROVED REQUIREMENTS TRACEABILITY - Planned coverage; Final execution remains separate.
**Initial develop baseline:** 6c6b164
**Scope integration baseline:** c9472a1
**Approved scope:** #265 / PR #304 merged at c9472a1
**Approved API contract:** PR #305 merged at 38d582c

## 1. Source References

- [Software Requirements Specification](../srs.md)
- [Functional and Non-Functional Requirements](../non-functional-requirements.md)
- [Product Backlog](../product-backlog.md)
- [OpenAPI contract](../../api/openapi.yaml)
- [Approved API 0.5.0 contract](https://github.com/seng321-7th-team/PantryChef/pull/305)
- [Figma frame mapping](../ui-ux/figma-links.md)
- [Existing QA traceability matrix](traceability-matrix.md)
- [Existing test cases](test-cases.md)
- [Quality metrics](quality-metrics.md)
- [Final task register](../sprint4-task-register.md)
- [Scope decision](https://github.com/seng321-7th-team/PantryChef/issues/265)

Existing Figma frames are reference designs, not evidence that
the Final implementation or updated design has been verified.

Existing TC identifiers refer to previously documented regression
cases. S4-RTC identifiers below are proposed candidate tests,
subject to QA reconciliation under S4-22 (#297).

## 2. Functional Requirements Traceability

| FR | US | API operation IDs | Figma reference | Related Final issues | Planned test coverage |
| --- | --- | --- | --- | --- | --- |
| FR-01 | US-01 | login, getCurrentUser | scr-01, scr-01b, scr-01c | #280, #283, #288 | TC-03, TC-18, TC-23, TC-25, TC-28 |
| FR-02 | US-02 | listIngredients, createIngredient, getIngredient, updateIngredient, deactivateIngredient | scr-04d through scr-04i | #269 | TC-04, TC-05, TC-14, TC-30, TC-31; S4-RTC-01 |
| FR-03 | US-03 | listInventory, getInventoryItem | scr-04a | #280, #272, #257 | TC-02, TC-06, TC-07, TC-08, TC-12, TC-16, TC-20; S4-RTC-02 |
| FR-04 | US-04 | createStockAdjustment | scr-04b, scr-04c | #269, #272 | TC-03, TC-05, TC-19; S4-RTC-01 |
| FR-05 | US-05 | listRecipes, replaceRecipe, listRecipeVersions, getRecipe, listMenuItems, createMenuItem, getMenuItem, updateMenuItem, deleteMenuItem | scr-06a, scr-06b, scr-06c, scr-06e, scr-06f, scr-06h | #269, #280, #272 | TC-01, TC-14; S4-RTC-01, S4-RTC-03 |
| FR-06 | US-06 | createOrder | scr-02a, scr-02b, scr-02c | #286, #256 | TC-03, TC-06, TC-07, TC-09, TC-10, TC-21; S4-RTC-13 |
| FR-07 | US-07 | createOrder; listReservations and getReservation (planned, not implemented) | scr-02a, scr-02b, scr-04k | #286 | TC-01, TC-06, TC-07, TC-08, TC-09, TC-15, TC-26, TC-33; S4-RTC-14 |
| FR-08 | US-08 | listOrders, getOrder | scr-03a | #259 | TC-03, TC-11, TC-21, TC-23 |
| FR-09 | US-09 | updateOrderStatus | scr-03b, scr-03c, scr-03d | #286, #259 | TC-03, TC-11, TC-12, TC-13, TC-15, TC-21, TC-24, TC-27 |
| FR-10 | US-10 | updateOrderStatus | scr-03e | #286, #259 | TC-11, TC-13, TC-21, TC-24, TC-28, TC-29 |
| FR-11 | US-11 | updateOrderStatus | scr-02d, scr-05d | #286, #256 | TC-13, TC-15, TC-16, TC-22 |
| FR-12 | US-12 | updateOrderStatus | scr-05b, scr-05c, scr-05f, scr-05g, scr-05h | #283, #286, #256 | TC-17, TC-18, TC-19, TC-22, TC-23, TC-25, TC-32 |
| FR-13 | US-13 | listAuditLogs, listStockMovements; listReservations (planned, not implemented) | scr-04j, scr-04k, scr-05a, scr-05e | #272, #257 | TC-05, TC-17, TC-19; S4-RTC-04 |
| FR-14 | US-14 | listLowStockAlerts, listInventory | scr-04a | #257 | TC-02, TC-20, TC-31; S4-RTC-05 |
| FR-15 | US-17 | listUsers, getUser, updateUser | scr-08a; reference design; gaps recorded in Section 6.2 | #269, #280, #283, #258 | S4-RTC-06 through S4-RTC-11 |
| FR-16 | US-18 | listOrders, getOrder, updateOrderStatus | scr-02a, scr-02d, scr-05c, scr-05f, scr-05g, scr-05h, scr-07a; differences recorded in Section 6.2 | #256, #259 | S4-RTC-12, S4-RTC-15 |
| FR-17 | US-19 | createOrder, getOrder, listOrders | scr-02a, scr-02b, scr-02c, scr-07a; recovery-state gaps recorded in Section 6.2 | #286, #256, #259 | S4-RTC-13, S4-RTC-14, S4-RTC-16 |

All functional requirements have planned coverage.
This statement concerns traceability only, not test execution.

### 2.1 Planned Reservation API Operations

S4-18 closure evidence confirms that GET /reservations and
GET /reservations/{reservationId} are present in API 0.5.0
but are not implemented.

These operations are confirmed as planned, unimplemented and outside the Final delivery scope by the Technical Lead and QA.
Their presence in the OpenAPI contract does not establish
runtime availability.

Atomic reservation behavior remains a mandatory business rule.
The planned read endpoints must not be confused with the
implemented reservation effects of order creation.

### Confirmed Final QA Disposition

On 21 December 2026, the Technical Lead and QA confirmed
the following coverage disposition.

| QA case | Confirmed coverage |
| --- | --- |
| A02 | Do not count unavailable reservation read endpoints as implemented or verified functionality. Retain authorization checks for implemented operations, order creation and atomic reservation verification. |
| A10 | Use existing PostgreSQL reservation records, stock movement history, implemented order history operations and audit evidence instead of unavailable reservation read APIs. |
| Q01 | Retain explicit availability/404 verification for the unimplemented endpoints. Existing 404 evidence covers the authenticated Manager case; it does not establish the result for every possible caller. |

Mandatory regression coverage remains unchanged, including
transactional integrity, concurrency, insufficient-stock rollback,
stock consumption, cancellation, idempotency and audit verification.

The existing browser E2E implementation remains applicable
without code changes according to QA.

The merged contract baseline remains API 0.5.0. PR #335
proposes API 0.5.1 metadata clarification without behavior changes.

QA-owned reservation coverage documentation was reconciled and merged through PR #325 at a09b74b.
No Final test execution, formal requirements approval or product
acceptance is claimed by these confirmations.

Evidence:

- [Technical Lead confirmation](https://github.com/seng321-7th-team/PantryChef/pull/310#issuecomment-7908455770).
- [QA confirmation](https://github.com/seng321-7th-team/PantryChef/pull/310#issuecomment-7922447483).
- [Proposed metadata clarification PR #335](https://github.com/seng321-7th-team/PantryChef/pull/335).

Source: [S4-18 closure evidence](https://github.com/seng321-7th-team/PantryChef/issues/288#issuecomment-7890896017).

## 3. Proposed Final Test Cases

| Test ID | Requirement | Scenario and expected result | Status |
| --- | --- | --- | --- |
| S4-RTC-01 | FR-02, FR-04, FR-05 | Invalid Manager form input is rejected with appropriate feedback and no unintended mutation. | Planned |
| S4-RTC-02 | FR-03 | Inventory pages follow the reviewed ordering under unchanged dataset conditions. | Planned |
| S4-RTC-03 | FR-05 | Identical current content returns the existing recipe without a new audit entry; concurrent identical requests create at most one version; retries after intervening changes compare against the current version. | Planned |
| S4-RTC-04 | FR-13 | Movement responses include the ingredient name and applicable unit snapshot. Historical unit behavior follows the reviewed contract. | Planned |
| S4-RTC-05 | FR-14 | Low-stock summary covers active low-stock ingredients across pages and excludes deactivated ingredients. | Planned |
| S4-RTC-06 | FR-15 | Manager lists and views accounts with applicable filters and pagination; unauthorized roles are denied. | Planned |
| S4-RTC-07 | FR-15 | Eligible account activation and deactivation succeed; self-deactivation and last-active-Manager deactivation, including concurrent attempts, are rejected. | Planned |
| S4-RTC-08 | FR-15 | Waiter permission grant/revoke succeeds; assignment to another role is rejected. | Planned |
| S4-RTC-09 | FR-15 | Staff status and permission changes produce audit evidence with old and new values. | Planned |
| S4-RTC-10 | FR-15 | Account status and permission changes take effect on the next protected request according to API 0.5.0. | Planned |
| S4-RTC-11 | FR-15 | Invalid updates are rejected; excluded create, role-change, password and deletion flows are not introduced. | Planned |
| S4-RTC-12 | FR-16 | Dedicated Waiter Orders shows own-order tracking, current statuses and appropriate loading, empty and failure states. | Planned |
| S4-RTC-13 | FR-06, FR-17 | A repeated logical order submission reuses its idempotency key; a new order uses a fresh key. | Planned |
| S4-RTC-14 | FR-07, FR-17 | Lost-response and concurrent retry scenarios produce at most one logical order effect and preserve inventory invariants. | Planned |
| S4-RTC-15 | FR-16 | Authorized Pending and late cancellation follow existing permission, reason, reservation and stock rules. Unauthorized attempts produce no mutation. | Planned |
| S4-RTC-16 | FR-17 | Confirmed rejection and uncertain outcome are distinguished; recovery UI does not report unconfirmed success. | Planned |

## 4. New User Story Acceptance Coverage

Numbers refer to the acceptance criteria in the Final backlog
candidate.

| User story | Acceptance criteria | Planned cases |
| --- | --- | --- |
| US-17 | 1, 2 | S4-RTC-06 |
| US-17 | 3, 4 | S4-RTC-07 |
| US-17 | 5, 6 | S4-RTC-08 |
| US-17 | 7 | S4-RTC-09 |
| US-17 | 8, 9 | S4-RTC-11 |
| US-17 | 10 | S4-RTC-10 |
| US-18 | 1, 5 | S4-RTC-12 |
| US-18 | 2, 3, 4 | S4-RTC-15 |
| US-19 | 1, 3 | S4-RTC-13 |
| US-19 | 2, 6 | S4-RTC-14; QA O02 and O10 |
| US-19 | 4, 5 | S4-RTC-16 |

## 5. Non-Functional Requirements Traceability

| NFR | Verification area | Planned evidence issues |
| --- | --- | --- |
| NFR-01 | Read p95 latency | #300 |
| NFR-02 | Order creation p95 and error rate | #300 |
| NFR-03 | Atomic transaction regression | #298, #301 |
| NFR-04 | Inventory invariant verification | #298, #300 |
| NFR-05 | Duplicate operation prevention | #286, #298, #299 |
| NFR-06 | Authorization and denied-operation checks | #283, #298, #299 |
| NFR-07 | Input validation | #269, #298, #299 |
| NFR-08 | Audit and traceability checks | #283, #298, #302 |
| NFR-09 | Operational feedback | #269, #256, #299 |
| NFR-10 | Role-specific UI | #258, #282, #299 |
| NFR-11 | Maintainability and architecture review | #288, #292, #260 |
| NFR-12 | API contract consistency | #280, #288 |
| NFR-13 | Browser compatibility | #299, #261 |
| NFR-14 | Automated verification and unit-only coverage | #273, #298, #299, #302 |
| NFR-15 | Failure recovery and transaction rollback | #286, #298 |
| NFR-16 | RPO and RTO verification | #276, #301 |
| NFR-17 | Authentication, token and secret protection | #283, #288, #270, #301 |

NFR acceptance thresholds are defined by the SRS and the Final
approved scope register. QA execution and formal acceptance remain pending.

## 6. Verification and Review Responsibilities

- S4-04 (#282): UI and business-rule acceptance.
- S4-05 (#285): independent Final product acceptance evidence.
- S4-22 (#297): QA plan and acceptance matrix reconciliation.
- S4-23 (#298): integration regression.
- S4-24 (#299): automated E2E verification.
- S4-25 (#300): formal performance measurements.
- S4-26 (#301): release candidate quality gate.
- S4-27 (#302): final test reports and traceability.

### 6.1 Approved QA Plan Case Crosswalk

Source: [S4-22 PR #318](https://github.com/seng321-7th-team/PantryChef/pull/318),
approved revision `c4a93fb02a86024029fd0e89faaec71d41f6794c`.

S4-22 received formal Product Owner approval on 18 December 2026.
PR #318 was merged into develop at
`b4605fb42dfe9b845308fe4dfc94dc24da12418a`.

- [Approved Final QA plan](final-test-plan.md)
- [Approved Final acceptance matrix](final-acceptance-matrix.md)
- [S4-22 issue #297](https://github.com/seng321-7th-team/PantryChef/issues/297)

CI #866 and post-merge CI #868 completed successfully.

| Requirements test ID | QA case ID |
| --- | --- |
| S4-RTC-01 | A03 |
| S4-RTC-02 | A05 |
| S4-RTC-03 | A09 |
| S4-RTC-04 | A10 |
| S4-RTC-05 | A06, A07 |
| S4-RTC-06 | S01 |
| S4-RTC-07 | S02 |
| S4-RTC-08 | S03 |
| S4-RTC-09 | S04 |
| S4-RTC-10 | S03 |
| S4-RTC-11 | S05 |
| S4-RTC-12 | O13 |
| S4-RTC-13 | O09 |
| S4-RTC-14 | O10; complementary O02 for US-19 AC2/AC6 |
| S4-RTC-15 | O06, O07 |
| S4-RTC-16 | O10 |

All 16 proposed requirements test identifiers are represented
in the approved Final QA acceptance matrix.

S4-22 QA plan approval and integration are complete. This
crosswalk establishes planned test coverage. Final requirements
freeze reconciliation is approved. Actual Final test execution remains separate.

No test has been recorded as executed or passed by this mapping.

### 6.2 Final Figma Reference Reconciliation

**Review date:** 17 December 2026.

**Reviewed baselines:** develop `c9472a1` and S4-02 candidate `1c2acf8`.

**Evidence:**

- [Frontend design assessment](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7815578964).
- [Product Owner decision](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7815722608).

The assessment examined the repository Figma mappings and user
flows. The live Figma file was not independently re-opened.

| Requirement | Existing design coverage | Identified gaps or differences | Verification responsibility |
| --- | --- | --- | --- |
| FR-15 / US-17 | scr-08a: active waiters and late-cancellation permission | Role/status filters, pagination, account details, activation/deactivation confirmation, self-deactivation and last-active-Manager rejection, loading, empty and error states | S4-03 (#269), S4-38 (#258), S4-04 (#282); S4-RTC-06 through S4-RTC-11 |
| FR-16 / US-18 | scr-02d, scr-05c, scr-05f, scr-05g, scr-05h; generic states in scr-07a | Screen-specific loading, empty and failure states; uncertain cancellation outcome; Active and today's orders title, created date/time, permission guidance instead of disabled action, inline 403 message instead of banner | S4-36 (#256), S4-39 (#259), S4-04 (#282); S4-RTC-12 and S4-RTC-15 |
| FR-17 / US-19 | scr-02b and scr-07a: confirmed rejection and connection-error retry reference | Unknown outcome with locked draft and Retry, expired 10-minute recovery window, duplicate warning, existing-order recovery and sign-out with unconfirmed order | S4-17 (#286), S4-36 (#256), S4-39 (#259), S4-04 (#282); S4-RTC-13, S4-RTC-14 and S4-RTC-16 |

**Product Owner disposition:** Retain the existing Figma frames
as reference designs and explicitly document Final differences.

This decision concerns design documentation only. It does not
waive approved functional requirements, authorization rules,
recovery behavior, accessibility or acceptance criteria.

Missing mandatory runtime behavior remains subject to correction
and verification. Release-blocking findings must be resolved
before acceptance. S4-04 must independently assess the actual
Final UI, record evidence and reconcile outstanding design gaps.

Any mandatory new or updated Figma deliverable identified by
the frontend owner or reviewer must be reconciled before closure.

No Final runtime or Figma interaction verification is claimed.

## 7. Outstanding Alignment

- S4-01 formal scope approval completed; PR #304 merged and #265 closed.
- S4-31 (#272) completed: PR #313 merged at efa0555. Recipe replacement, inventory ordering and movement response evidence recorded in the [closure comment](https://github.com/seng321-7th-team/PantryChef/issues/272#issuecomment-7818850820). Final release regression remains pending.
- S4-18 (#288) completed: PR #323 merged at 734ef3d. Contract and authorization verification evidence recorded in the [closure comment](https://github.com/seng321-7th-team/PantryChef/issues/288#issuecomment-7890896017). Planned reservation endpoints remain explicitly distinguished; QA scope disposition confirmed on 21 December; QA documentation reconciliation completed through PR #325; Final regression remains pending.
- Final Figma document assessment and Product Owner disposition recorded in Section 6.2; S4-02 independent approval obtained; S4-04 runtime verification remains pending.
- QA plan approved and merged through PR #318; all 16 planned mappings preserved; reservation operation coverage disposition confirmed by QA and the Technical Lead; independent S4-02 approval obtained; Final execution remains separate.
- Team story point reconciliation completed on 20 December 2026: US-17 (8 SP), US-18 (5 SP), US-19 (5 SP).
- ADR-001 historical source limitation confirmed by the Technical Lead; see the [freeze record](../sprint4-requirements-freeze.md).
- [Product Owner freeze authorization](https://github.com/seng321-7th-team/PantryChef/pull/310#issuecomment-7923734655) recorded on 21 December 2026; independent S4-02 approval obtained and PR #310 merged at 89d1a85.

US-15 and US-16 remain outside the approved Final scope and
are not treated as Final delivery commitments.

No Final test case is recorded as executed or passed by this
requirements-planning document.
