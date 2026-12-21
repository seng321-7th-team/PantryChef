# PantryChef - Final UI and Business-rule Acceptance Review

**Task:** S4-04 (#282)
**Owner:** Burcu Ucuk
**Independent reviewer:** Tugce Cevik
**Version:** 0.2
**Date:** 21 December 2026
**Status:** Draft acceptance candidate

## 1. Purpose and Scope

This review evaluates the Final Sprint interfaces against
the functional requirements, user stories, documented Figma
references and mandatory business rules.

It combines Product Owner desktop observations with
revision-specific automated verification evidence.

This document does not constitute Final Release Candidate
acceptance under S4-05.

## 2. Source Baseline

- [Approved Final scope, PR #304](https://github.com/seng321-7th-team/PantryChef/pull/304)
- [S4-02 requirements candidate, PR #310](https://github.com/seng321-7th-team/PantryChef/pull/310)
- [Figma design references](figma-links.md)
- [Final QA acceptance matrix](../testing/final-acceptance-matrix.md)
- [Final automated browser regression](../testing/final-e2e-testing.md)
- [Manager and Staff form quality](sprint4-manager-staff-form-quality.md)

The S4-02 requirements candidate remains subject to formal
freeze authorization and independent approval.

## 3. Tested Revision and Environment

| Item | Evidence |
| --- | --- |
| Tested application revision | b7dfa336c4dee92fe3c1b89fcdb2fa952aaa414f |
| Operating system | Windows |
| Manual browser | Microsoft Edge desktop |
| Docker Engine | 29.10.1 |
| Docker Compose | 5.8.1 |
| Database | PostgreSQL 18.7 |
| Compose project | pantrychef-s404-282 |
| Database name | pantrychef_s4_e2e |
| Application mode | Real HTTP API |
| Web endpoint | http://127.0.0.1:18082 |
| API and database health | UP / UP |
| Final fixture preparation | PASS |
| Additional Staff fixtures | 27 |
| Tomato opening stock | 30000 g |

An isolated database and dedicated Compose project were
used. No production data or credentials are included.

The Sprint 3 release identity remains unchanged:
67f488acf0f612342e2ba98a01d5db366b6b9a6d.

## 4. Product Owner Desktop Observations

| ID | Observation | Result |
| --- | --- | --- |
| PO-UI-01 | Manager Inventory opens with real API data and inventory balance columns | PASS |
| PO-UI-02 | Global banner displays 51 qualifying ingredients and summarizes additional records | PASS |
| PO-UI-03 | Low-stock filter preserves the global count of 51 | PASS |
| PO-UI-04 | Manager Staff screen shows role and account filters, active/inactive status and permission information | PASS |
| PO-UI-05 | Waiter navigation exposes New order and dedicated Orders screen | PASS |
| PO-UI-06 | Waiter empty-order state, refresh control and late-cancellation guidance are visible | PASS |
| PO-UI-07 | Chef-specific Kitchen navigation and empty-queue state are visible | PASS |
| PO-UI-08 | Manager, Waiter and Chef sessions show the corresponding role identity | PASS |

These results are limited to the observed desktop states.
They do not independently establish all workflow mutations,
negative authorization cases or responsive behavior.

Five desktop screenshots are published in the [Product Owner verification evidence](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7923497410).

## 5. Automated Browser Verification

Source: [Develop CI run #914](https://github.com/seng321-7th-team/PantryChef/actions/runs/50671922268).

| Browser project | Passed | Failed | Evidence |
| --- | --- | --- | --- |
| Chromium | 11 | 0 | [Job](https://github.com/seng321-7th-team/PantryChef/actions/runs/50671922268/job/156357684358) |
| Firefox | 11 | 0 | [Job](https://github.com/seng321-7th-team/PantryChef/actions/runs/50671922268/job/156357684465) |
| Total executions | 22 | 0 | 11 distinct scenarios |

All eight CI jobs completed successfully.

The following results are automated evidence, not repeated
manual Product Owner executions.

| ID | Verified scenario | Result |
| --- | --- | --- |
| E2E-01 | Health, role authentication and restricted Staff access | PASS |
| E2E-02 | Global low stock, 50+1 pagination, threshold and restock | PASS |
| E2E-03 | Waiter order, Chef Preparing/Ready and Manager inventory | PASS |
| E2E-04 | Lost response, same idempotency key and one committed order | PASS |
| E2E-05 | Exact stock, competing Waiter rejection and Pending cancellation | PASS |
| E2E-06 | Authorized late cancellation without stock restoration | PASS |
| E2E-07 | Insufficient stock rejection without creation of an order | PASS |
| E2E-08 | Deterministic kitchen polling | PASS |
| E2E-09 | Real 20-second kitchen polling | PASS |
| E2E-10 | Staff pagination and permission grant/revoke | PASS |
| E2E-11 | Active-session deactivation and account reactivation | PASS |

## 6. Screen-to-Requirement Verification Matrix

| Requirement | User story | Figma reference | Evidence and disposition |
| --- | --- | --- | --- |
| FR-01 | US-01 | scr-01, scr-01b, scr-01c | PO-UI-08, E2E-01 |
| FR-02 | US-02 | scr-04d through scr-04i | S4-03 form evidence; remaining runtime variants pending |
| FR-03 | US-03 | scr-04a | PO-UI-01, E2E-02, E2E-03 |
| FR-04 | US-04 | scr-04b, scr-04c | E2E-02 restock; S4-03 validation evidence |
| FR-05 | US-05 | scr-06a through scr-06h | S4-03 and S4-31 evidence; remaining runtime variants pending |
| FR-06 | US-06 | scr-02a, scr-02b, scr-02c | E2E-03, E2E-04, E2E-07 |
| FR-07 | US-07 | scr-02a, scr-02b | E2E-03, E2E-05, E2E-07 |
| FR-08 | US-08 | scr-03a | PO-UI-07, E2E-08, E2E-09 |
| FR-09 | US-09 | scr-03b, scr-03c, scr-03d | E2E-03; further conflict variants pending |
| FR-10 | US-10 | scr-03e | E2E-03 |
| FR-11 | US-11 | scr-02d, scr-05d | E2E-05 |
| FR-12 | US-12 | scr-05b, scr-05c, scr-05f, scr-05g, scr-05h | E2E-06 |
| FR-13 | US-13 | scr-04j, scr-05a, scr-05e | S4-31/S4-37 evidence reconciliation pending |
| FR-14 | US-14 | scr-04a | PO-UI-02, PO-UI-03, E2E-02 |
| FR-15 | US-17 | scr-08a | PO-UI-04, E2E-01, E2E-10, E2E-11 |
| FR-16 | US-18 | scr-02a, scr-02d, scr-05c, scr-05f, scr-05g, scr-05h, scr-07a | PO-UI-05, PO-UI-06, E2E-05, E2E-06 |
| FR-17 | US-19 | scr-02a, scr-02b, scr-02c, scr-07a | E2E-04, E2E-07; remaining recovery variants pending |

All 17 functional requirements are represented.
Coverage of a requirement does not imply execution of
every associated acceptance criterion.

## 7. Business-rule Verification

| Business rule | Supporting evidence | Status |
| --- | --- | --- |
| BR-01 Supported order states | E2E-03, E2E-05, E2E-06 | Covered |
| BR-02 Atomic reservation | E2E-05, E2E-07 | Selected scenarios covered |
| BR-03 Available = on hand - reserved | E2E-03, E2E-05 | Covered |
| BR-04 Pending reservation without consumption | E2E-03 | Covered |
| BR-05 Preparing consumes reserved stock | E2E-03 | Covered |
| BR-06 Ready causes no additional deduction | E2E-03 | Covered |
| BR-07 Pending cancellation releases reservation | E2E-05 | Covered |
| BR-08 Elevated late-cancellation authorization | E2E-06 | Selected scenarios covered |
| BR-09 No automatic late-cancellation restock | E2E-06 | Covered |
| BR-10 Unauthorized operations are rejected | E2E-01, E2E-06 | Selected scenarios covered |
| BR-11 Duplicate requests do not duplicate effects | E2E-04 | Selected scenario covered |
| BR-12 Operational traceability | S4-17, S4-31 and QA audit evidence | Reconciliation pending |
| BR-13 Zero initial stock and separate opening adjustment | S4-03 and S4-31 evidence | Reconciliation pending |

Concurrency, complete negative authorization and audit
atomicity require their corresponding integration evidence.

## 8. Final Design Reconciliation

The existing Figma frames remain reference designs under
the Product Owner decision recorded in S4-02.

| Area | Desktop observation and disposition |
| --- | --- |
| Staff | Expanded account status and role-filter interface observed; detailed interaction and responsive evidence pending |
| Waiter Orders | Dedicated navigation, empty state, refresh and permission guidance observed |
| Retry and recovery | Lost-response recovery supported by E2E-04; additional recovery states require evidence reconciliation |
| Global low stock | Global count and independent filtering observed; paging and restock supported by E2E-02 |
| Reservation read screens | Planned read endpoints are outside the Final scope; mandatory atomic reservation effects remain in scope |

The live Figma prototype was not independently reopened.
Documented design references must not be confused with
completed interactive Figma verification.

## 9. Findings and Remaining Verification

| ID | Finding | Classification | Owner | Affected scope | Action and retest |
| --- | --- | --- | --- | --- | --- |
| F-01 | Responsive and keyboard evidence incomplete | Open verification gate | Burcu / Tugce | NFR-09, NFR-13, Q02 | Review 375/768 px and keyboard evidence under S4-41 |
| F-02 | Additional loading, error and recovery states require reconciliation | Open verification gate | Burcu / Tugce / Beyzanur | FR-14 through FR-17 | Review component and QA evidence; perform targeted checks for uncovered states |
| F-03 | Complete history and audit evidence not reconciled | Open verification gate | Burcu / Ayse / Emre | FR-13, BR-12, BR-13 | Link relevant integration and implementation evidence |
| F-04 | Formal requirements freeze pending | Dependency | Burcu / Bilgesu | S4-02 | Reconcile approved requirements after PR #310 approval |
| F-05 | Local npm installation reported 19 advisories: 1 low and 18 moderate | Triage pending; release impact undetermined | Ayse / Emre | Security and dependency quality | Assess affected dependency paths and record disposition |
| F-06 | Desktop screenshot evidence published | Resolved | Burcu | PO-UI-01 through PO-UI-08 | Five screenshots attached to PR #338; independent review pending |

No release-blocking product defect was observed in the
executed desktop checks or cited browser scenarios.
This does not establish the absence of defects in unverified areas.

No unresolved verification gate is accepted as a
non-blocking limitation without an explicit disposition.

## 10. Dependency Status

| Task | Status |
| --- | --- |
| S4-01 (#265) | Completed |
| S4-02 (#267) | Formal freeze and approval pending |
| S4-03 (#269) | Completed |
| S4-36 (#256) | Closed |
| S4-37 (#257) | Closed |
| S4-38 (#258) | Closed |
| S4-39 (#259) | Closed |
| S4-41 (#261) | Responsive and release smoke evidence pending |

## 11. Product Owner Decision

The observed desktop states and automated browser scenarios
are acceptable within their recorded verification scope.

Formal S4-04 acceptance remains pending requirements freeze,
remaining evidence reconciliation, findings disposition and
independent reviewer approval.

Unexecuted checks are not represented as passed.
Final release acceptance remains the responsibility of S4-05.
