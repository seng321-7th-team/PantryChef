# PantryChef - Final UI and Business-rule Acceptance Review

**Task:** S4-04 (#282)
**Owner:** Burcu Ucuk
**Independent reviewer:** Tugce Cevik
**Version:** 0.7
**Date:** 23 December 2026
**Status:** Independently reviewed documentation - formal acceptance pending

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
- [Approved Final requirements baseline, PR #310](https://github.com/seng321-7th-team/PantryChef/pull/310)
- [Figma design references](figma-links.md)
- [Final QA acceptance matrix](../testing/final-acceptance-matrix.md)
- [Final automated browser regression](../testing/final-e2e-testing.md)
- [Manager and Staff form quality](sprint4-manager-staff-form-quality.md)

The Final requirements freeze was approved on 21 December 2026.
PR #310 merged at 89d1a85, and the version 1.0 freeze record
was finalized through PR #339 at 5091adb.

- [Approved freeze record](../sprint4-requirements-freeze.md)
- [Approved requirements traceability](../testing/sprint4-requirements-traceability.md)
- [Freeze finalization PR #339](https://github.com/seng321-7th-team/PantryChef/pull/339)

FR-01 through FR-17 and BR-01 through BR-13 are reviewed
against the approved requirements baseline.

The documentation baseline update does not change the
application revision actually tested on 21 December.

Files under `frontend/src`, `backend/test` and `api/` changed
after b7dfa33 through PRs #336, #340, #343 and #335;
the historical Product Owner observations do not verify
those subsequent changes.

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

The Product Owner desktop checks used the loopback HTTP
endpoint only. Non-loopback LAN access using http://<IP>
was not independently retested by the Product Owner.

The S4-39 fix was merged through PR #332 at 5a22b8f.
Its implementation evidence includes successful order
submission, kitchen transition and cancellation in Chromium
over a non-secure, non-loopback HTTP origin.

Source: [S4-39 verification evidence](https://github.com/seng321-7th-team/PantryChef/issues/259#issuecomment-7892208106).

Independent second-device LAN verification is recorded in Section 5.6 and remains distinct
from the completed loopback desktop observations.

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

### 4.1 Additional Product Owner Keyboard Verification

Date: 22 December 2026.
Environment: Windows, Chrome desktop, existing isolated Docker
Compose stack running application revision b7dfa33.

| ID | Verification | Result |
| --- | --- | --- |
| PO-KB-01 | Manager opens the New ingredient dialog using the keyboard, closes it with Escape and verifies focus returns to New ingredient | PASS |
| PO-KB-02 | Waiter navigates to Orders using Tab and Enter and activates Refresh using the keyboard | PASS |

These checks were performed manually by the Product Owner.
The results apply only to the verified interactions.

Complete accessibility and Final RC responsive verification
are not established by these observations.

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

### 5.1 Supporting Implementation and QA Evidence

The following approved implementation and integration
records supplement the desktop and CI #914 observations.

| Source | Supporting evidence |
| --- | --- |
| [S4-03, PR #322](https://github.com/seng321-7th-team/PantryChef/pull/322) | Manager form validation, feedback and Staff update validation |
| [S4-36, PR #317](https://github.com/seng321-7th-team/PantryChef/pull/317) | Dedicated Waiter Orders, authorized cancellation, uncertain submission recovery, conflicting retry and responsive checks at 375/768 px |
| [S4-38, PR #321](https://github.com/seng321-7th-team/PantryChef/pull/321) | Staff pagination, filtering, permission changes, deactivation, authorization, uncertain updates, selected keyboard interactions and responsive checks |
| [S4-31, PR #313](https://github.com/seng321-7th-team/PantryChef/pull/313) | Inventory ordering, recipe replacement idempotency and movement name/unit snapshots |
| [S4-37, PR #324](https://github.com/seng321-7th-team/PantryChef/pull/324) | History rendering using recorded ingredient names and units |
| [S4-23, PR #325](https://github.com/seng321-7th-team/PantryChef/pull/325) | PostgreSQL regression, transaction rollback, concurrency, authorization and audit atomicity |

The [Final integration regression report](../testing/final-integration-regression.md)
records 40 integration suites and 379 passing tests for
its documented verification revisions.

BR-13 is additionally supported by the integration cases
in backend/test/integration/inventory.integration.spec.ts:

- createStockRecord adds a zero stock row in the caller transaction.
- adds opening stock with an ADJUSTMENT movement and a STOCK_ADJUSTED audit entry.

These cases are present in the tested b7dfa33 baseline.
The cited results remain attributable to their original
test owners, environments and revisions.

They are not new manual Product Owner executions.

### 5.2 QA Evidence Reconciliation

On 22 December 2026, Beyzanur Alpay confirmed existing
verification evidence for develop revision 25683fa.

Source: [Independent QA confirmation](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7960301870).

| Verification | Result |
| --- | --- |
| Develop CI #959 | PASS |
| Chromium E2E | 11/11 PASS |
| Firefox E2E | 11/11 PASS |
| Frontend unit and component tests | PASS |

Existing evidence covers lost-response recovery with the
same idempotency key, stock rejection, polling, session
invalidation, loading and error handling, retry-window
expiry and selected Staff read failures.

No redundant automated execution was performed.

The targeted visual verification of ambiguous cancellation,
expiry warnings, duplicate-order warnings and sign-out
warning behavior is recorded in Section 5.3.

### 5.3 Targeted Product Owner Visual Verification

Date: 22 December 2026.
Tested application revision: b7dfa33.
Environment: Windows, Chrome, 1440 x 900 viewport,
isolated Docker Compose stack and Playwright.

| ID | Targeted scenario | Result |
| --- | --- | --- |
| F-02.1 | Ambiguous cancellation and prevention of a new cancellation before successful refresh | PASS |
| F-02.2 | Expired retained attempt, warning displayed and Retry unavailable | PASS |
| F-02.3 | Duplicate-order warning displayed before starting another attempt | PASS |
| F-02.4 | Sign-out warning displayed and Stay preserves the unresolved attempt | PASS |

Four targeted browser scenarios passed.
Six screenshots were captured and visually inspected.

Evidence: [Published visual verification](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7964316713).

Order creation and cancellation requests were intercepted.
Cancellation used a synthetic browser-only order.
Retry expiry was simulated through browser session storage.

These results establish scoped browser interaction and visual
verification of the four targeted scenarios, not backend
transaction verification, exhaustive accessibility verification
or Final RC acceptance.

### 5.4 Backend Dependency Advisory Disposition

The Technical Lead assessed the backend dependency lockfile
at develop revision 76b9f80 on 22 December 2026.

| Assessment | Result |
| --- | --- |
| All reported backend advisories | 19 (1 low, 18 moderate) |
| Production dependencies using --omit=dev | 0 advisories |
| Identified exposure | Development and build/test dependencies |
| Technical Lead release disposition | Non-blocking |
| Dependency upgrade during freeze | Not required |

The Technical Lead confirmed that the API runtime image
excludes development dependencies through npm prune --omit=dev.

Source: [Technical Lead assessment](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7964098029).

This disposition applies to the assessed backend revision.
Final RC equivalence and applicable DevOps confirmation
remain separate verification activities.

### 5.5 Frontend Dependency Advisory Assessment

On 22 December 2026, the frontend reviewer assessed the
frontend dependency lockfile, unchanged between a202843
and 76b9f80, using Node 24.19.0.

| Assessment | Result |
| --- | --- |
| npm audit | 0 vulnerabilities |
| npm audit --omit=dev | 0 vulnerabilities |
| Frontend dependency blocker | None identified |

Source: [Frontend reviewer assessment](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7964900470).

Together with the backend Technical Lead assessment,
this supports a non-blocking disposition for F-05 within
the assessed revisions. Final RC dependency equivalence
and applicable quality gates remain separate.

### 5.6 Independent Second-device LAN Verification

Date: 23 December 2026.
Tested revision: develop c1ab597.
Environment: isolated Docker Compose stack, iPhone 12,
Safari 27.3, same Wi-Fi network and plain HTTP access
through the host PC's local IP address.

| ID | Verification | Result | Server evidence |
| --- | --- | --- | --- |
| LAN-01 | Waiter sign-in | PASS | POST /v1/auth/login 200 |
| LAN-02 | Place Tomato Soup order | PASS | POST /v1/orders 201 |
| LAN-03 | Cancel Pending order | PASS | PATCH /v1/orders/{id}/status 200 |

Emre reported no observed phone-side errors or HTTP
4xx/5xx responses during these scenarios.

Source: [DevOps second-device verification](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7996181759).

The Product Owner accepts this evidence for the targeted
Waiter LAN workflow and S4-39 plain-HTTP compatibility.

Manager and Chef mobile workflows, other browsers and
the exact Final RC were not verified in this execution.
These limitations remain explicitly recorded.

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
| FR-13 | US-13 | scr-04j, scr-05a, scr-05e | S4-31, S4-37 and S4-23 history and audit evidence |
| FR-14 | US-14 | scr-04a | PO-UI-02, PO-UI-03, E2E-02 |
| FR-15 | US-17 | scr-08a | PO-UI-04, E2E-01, E2E-10, E2E-11; S4-38 interaction evidence |
| FR-16 | US-18 | scr-02a, scr-02d, scr-05c, scr-05f, scr-05g, scr-05h, scr-07a | PO-UI-05, PO-UI-06, E2E-05, E2E-06; S4-36 interaction evidence |
| FR-17 | US-19 | scr-02a, scr-02b, scr-02c, scr-07a | E2E-04, E2E-07 and S4-36 retry evidence; four targeted recovery scenarios verified in Section 5.3; broader RC verification pending |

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
| BR-12 Operational traceability | S4-31, S4-37, S4-23 history, audit and rollback evidence | Selected integration scenarios covered |
| BR-13 Zero initial stock and separate opening adjustment | Inventory integration cases in Section 5.1; S4-03 validation | Integration evidence identified; no new manual execution |

Concurrency, complete negative authorization and audit
atomicity require their corresponding integration evidence.

## 8. Final Design Reconciliation

The existing Figma frames remain reference designs under
the Product Owner decision recorded in S4-02.

| Area | Desktop observation and disposition |
| --- | --- |
| Staff | Desktop account and role filters observed; S4-38 supplies additional interaction, responsive and selected keyboard evidence |
| Waiter Orders | Dedicated navigation, empty state, refresh and permission guidance observed |
| Retry and recovery | Lost-response recovery supported by E2E-04 and S4-36; four targeted recovery scenarios verified in Section 5.3 |
| Global low stock | Global count and independent filtering observed; paging and restock supported by E2E-02 |
| Reservation read screens | Planned read endpoints are outside the Final scope; mandatory atomic reservation effects remain in scope |

The live Figma prototype was not independently reopened.
Documented design references must not be confused with
completed interactive Figma verification.

## 9. Findings and Remaining Verification

Independent preliminary review:
[PR #338 review findings](https://github.com/seng321-7th-team/PantryChef/pull/338#issuecomment-7924099473).

Severity describes the significance of a finding or
verification gap, not an unconfirmed application defect.

| ID | Finding | Severity | Owner | Affected scope | Corrective action | Retest or verification result | Acceptance decision |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F-01 | Responsive and keyboard evidence incomplete | Medium - verification gap | Burcu | NFR-09, NFR-13, Q02 | Reuse S4-36/S4-38 evidence and record remaining keyboard checks separately | PO-KB-01 and PO-KB-02 PASS; existing responsive and Staff interaction evidence identified; Final RC responsive verification pending | PARTIALLY VERIFIED - recorded keyboard checks passed; remaining accessibility and RC responsive verification pending |
| F-02 | Additional loading, error and recovery states | High - verification gap | Burcu / Beyzanur | FR-14 through FR-17 | Reconcile component, browser and QA evidence; target uncovered states | QA reconciliation completed against CI #959; four targeted browser scenarios PASS and six screenshots reviewed | TARGETED VERIFICATION COMPLETE - scoped PO acceptance; independently confirmed on 23 December |
| F-03 | History and audit evidence reconciliation | Medium | Burcu / Ayse / Emre | FR-13, BR-12, BR-13 | Link implementation, inventory integration and QA evidence | Supporting sources identified in Sections 5.1, 6 and 7; no additional manual run | Evidence reconciliation complete; independently confirmed on 23 December |
| F-04 | Formal requirements freeze dependency | High - resolved dependency | Burcu / Bilgesu | S4-02 | Reconcile approved requirements and version 1.0 freeze | PASS - PR #310 and PR #339 merged | RESOLVED - approved baseline adopted |
| F-05 | Local backend npm installation reported 19 advisories | Undetermined release impact; 1 low and 18 moderate reported by npm | Ayse / Emre | Dependency security and quality | Triage dependency paths, production exposure and necessary remediation | Backend assessment confirms 19 development-only advisories and zero production dependency advisories; frontend assessment reports zero advisories | NON-BLOCKING - backend and frontend dispositions recorded; applicable DevOps and Final RC reconciliation pending |
| F-06 | Desktop screenshot publication | Low - documentation evidence | Burcu | PO-UI-01 through PO-UI-08 | Publish screenshots in PR #338 | PASS - five screenshots confirmed by the independent reviewer against eight observations | RESOLVED - observed desktop evidence accepted |
| F-07 | Non-loopback LAN verification limitation | Medium - verification gap | Burcu / Emre | S4-39 and operational UI workflows | Distinguish prior non-secure Chromium verification from local desktop checks and second-device verification | Emre verified Waiter sign-in, order creation and Pending cancellation on iPhone/Safari over LAN at c1ab597; see Section 5.6 | TARGETED LAN VERIFICATION COMPLETE - evidence independently confirmed; scoped PO acceptance; other roles, browsers and exact RC remain unverified |

Burcu is responsible for any remaining Product
Owner keyboard checks. S4-41 (#261) covers release
candidate smoke verification and responsive screenshots
at 375 px and 768 px, not the outstanding keyboard check.

Tugce remains the independent S4-04 reviewer and is not
assigned ownership of the S4-04 corrective findings.

S4-41 (#261) is now closed. The [UI smoke record](sprint4-user-guide-and-smoke-record.md)
includes 16 responsive screenshots at 375 and 768 px
on c66e71b and application-file equivalence at the
freeze revision d836958. Remaining accessibility checks
and exact Final RC acceptance are not established by this evidence.

The npm advisories are historical local installation
observations, not established production vulnerabilities
or accepted security exceptions. No dependency upgrade or
forced audit fix was performed as part of this review.

No release-blocking product defect was observed in the
executed desktop checks or cited browser scenarios.
This does not establish the absence of defects in unverified
areas.

Open findings require explicit disposition before formal
S4-04 acceptance. No mandatory verification is waived.

## 10. Dependency Status

| Task | Status |
| --- | --- |
| S4-01 (#265) | Completed |
| S4-02 (#267) | Completed - PR #310 and PR #339 merged; freeze v1.0 approved |
| S4-03 (#269) | Completed |
| S4-36 (#256) | Closed |
| S4-37 (#257) | Closed |
| S4-38 (#258) | Closed |
| S4-39 (#259) | Closed |
| S4-41 (#261) | Closed - smoke and responsive evidence recorded; exact Final RC reconciliation remains separate |

## 11. Product Owner Decision

The observed desktop states and automated browser scenarios
are acceptable within their recorded verification scope.

The S4-02 requirements freeze dependency is complete.

On 23 December 2026, Tugce Cevik approved the v0.6
documentation in PR #338 and independently confirmed
the F-02, F-03 and F-07 evidence.

Source: https://github.com/seng321-7th-team/PantryChef/pull/338

Version 0.7 records the requested revision-scope clarification.

Documentation approval does not constitute formal S4-04
or Final product acceptance. Remaining findings and
applicable S4-05 verification must still be reconciled.

Supporting implementation and QA results are accepted as
evidence within their recorded verification scope, without
claiming unexecuted manual checks as passed.

Unexecuted checks are not represented as passed.
Final release acceptance remains the responsibility of S4-05.
