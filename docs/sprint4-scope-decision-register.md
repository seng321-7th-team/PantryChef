# PantryChef — Final Scope & Decision Register

**Course:** BM321 — Software Engineering
**Team:** Team 7
**Sprint:** Sprint 4 — Final Project Delivery
**Version:** 0.4 — Scope review candidate
**Document owner:** Burcu Ucuk
**Independent reviewer:** Ayse Dural
**Related issue:** [S4-01 — #265](https://github.com/seng321-7th-team/PantryChef/issues/265)
**Initial review date:** 15 December 2026
**Planning baseline:** `1dac8c15e27e3251db15ac56f4a8ab56bd171a5a`
**Historical release:** `sprint-3`
**Historical release SHA:** `67f488acf0f612342e2ba98a01d5db366b6b9a6d`
**Status:** Staff scope and QA feasibility confirmed; independent Technical Lead review pending

## 1. Purpose

This document establishes the proposed Final Sprint product scope,
business-rule baseline, quality requirements and centralized
Product Owner decision register.

It distinguishes:

- Previously accepted Sprint 3 requirements.
- Proposed Final Sprint improvements.
- Conditional functionality requiring team confirmation.
- Mandatory delivery and verification requirements.
- Explicitly excluded functionality.
- Pending decisions and outstanding verification activities.

Scope approval does not constitute implementation completion
or successful product acceptance.

### 1.1 Source Baseline

| ID | Source |
| --- | --- |
| SRC-01 | [Software Requirements Specification](srs.md) |
| SRC-02 | [Product Backlog](product-backlog.md) |
| SRC-03 | [Functional and Non-Functional Requirements](non-functional-requirements.md) |
| SRC-04 | [OpenAPI contract](../api/openapi.yaml) |
| SRC-05 | [Sprint 3 meeting records](sprint3-meeting-notes.md) |
| SRC-06 | [Sprint 3 MVP acceptance review](testing/sprint3-mvp-acceptance-review.md) |
| SRC-07 | [Sprint 3 submission evidence](sprint3-submission.md) |
| SRC-08 | [Quality metrics and verification criteria](testing/quality-metrics.md) |
| SRC-09 | [Final Sprint RACI](sprint4-raci.md) |
| SRC-10 | [Final Sprint task register](sprint4-task-register.md) |
| SRC-11 | [Final Sprint dependency matrix](sprint4-dependency-matrix.md) |
| SRC-12 | [Final Sprint working agreement](sprint4-working-agreement.md) |
| SRC-13 | [S4-01 initial decision proposals](https://github.com/seng321-7th-team/PantryChef/issues/265#issuecomment-7713466122) |
| SRC-14 | [DevOps NFR confirmation](https://github.com/seng321-7th-team/PantryChef/issues/265#issuecomment-7735920709) |
| SRC-15 | [Technical Lead feasibility](https://github.com/seng321-7th-team/PantryChef/issues/265#issuecomment-7765806911) |
| SRC-16 | [Frontend and integration feasibility](https://github.com/seng321-7th-team/PantryChef/issues/265#issuecomment-7770434033) |
| SRC-17 | [Product Owner reduced scope decision](https://github.com/seng321-7th-team/PantryChef/issues/265#issuecomment-7770492118) |
| SRC-18 | [Approved and merged API 0.5.0 contract](https://github.com/seng321-7th-team/PantryChef/pull/305) |
| SRC-19 | [QA feasibility and NFR confirmation](https://github.com/seng321-7th-team/PantryChef/issues/265#issuecomment-7780418558) |
| SRC-20 | [Scrum Master dependency reconciliation](https://github.com/seng321-7th-team/PantryChef/issues/265#issuecomment-7780505892) |

## 2. Sprint 3 Accepted Product Baseline

Sprint 3 established the operational PantryChef MVP for
Waiter, Chef and Restaurant Manager roles.

The historical Product Owner acceptance decision was ACCEPTED,
with 12/12 acceptance criteria passed.

The recorded backend unit-only line coverage was 84.27%.

These results apply to the historical Sprint 3 release.
They must not be represented as verified Final Sprint results.

### 2.1 Preserved Functional Requirements

| Requirement | User story | Functional area | Proposed Final priority |
| --- | --- | --- | --- |
| FR-01 | US-01 | Authentication and role-based authorization | MUST |
| FR-02 | US-02 | Ingredient management | MUST |
| FR-03 | US-03 | Inventory quantity visibility | MUST |
| FR-04 | US-04 | Authorized stock adjustments | MUST |
| FR-05 | US-05 | Recipe and menu management | MUST |
| FR-06 | US-06 | Authorized order creation | MUST |
| FR-07 | US-07 | Atomic ingredient reservation | MUST |
| FR-08 | US-08 | Pending order visibility | MUST |
| FR-09 | US-09 | Preparation and stock consumption | MUST |
| FR-10 | US-10 | Ready status transition | MUST |
| FR-11 | US-11 | Pending order cancellation | MUST |
| FR-12 | US-12 | Authorized late cancellation | MUST |
| FR-13 | US-13 | Order, inventory and audit history | MUST |
| FR-14 | US-14 | Low-stock monitoring | MUST |

Existing identifiers and historical acceptance evidence
shall remain unchanged.

S4-02 will establish the detailed Final requirements,
user-story and acceptance-test traceability baseline.

## 3. Proposed Final Functional Scope

| Scope item | Priority | Planned task | Status |
| --- | --- | --- | --- |
| Preserve existing FR-01 through FR-14 | MUST | S4-02, S4-04, S4-05 | Existing baseline |
| Dedicated Waiter Orders | MUST | S4-36 | Proposed |
| Retry and recovery UX | MUST | S4-17, S4-36 | Proposed |
| Global low-stock monitoring | MUST | S4-37 | Proposed |
| Inventory and history improvements | MUST | S4-31, S4-37 | Proposed |
| API 0.5.0 contract alignment | MUST | S4-15, S4-18 | Contract merged; implementation compatibility verification pending |
| Order lifecycle and idempotency hardening | MUST | S4-17 | Proposed |
| Manager form quality and validation | MUST | S4-03 | Proposed |
| Reduced Manager-only staff administration | MUST | S4-03, S4-16, S4-38 | PO decision recorded; formal review pending |
| Real-stack frontend integration | MUST | S4-39, S4-41 | Proposed |
| Critical security and reliability remediation | MUST | S4-20, S4-40 | Proposed |
| Low-risk maintainability refactoring | SHOULD | S4-18, S4-20, S4-40 | Proposed |

This classification is a Product Owner proposal.
It does not claim that the proposed functionality
has already been implemented or accepted.

## 4. Prioritization and Change Control

### MUST

Required product behavior, critical business rules,
mandatory academic deliverables and release-blocking
quality conditions.

### SHOULD

Beneficial improvements that may be deferred through
an explicit Product Owner decision when capacity is limited.

### CONDITIONAL

Functionality requiring a documented scope decision
before dependent implementation and acceptance.

### OUT OF SCOPE

Functionality excluded from the current delivery baseline.

Any material scope change must document its rationale,
affected requirements, dependencies, capacity impact,
acceptance conditions and responsible decision-makers.

Mandatory Final deliverables cannot be removed through
ordinary backlog prioritization.

## 5. Proposed Out-of-Scope Functionality

| Functionality | Proposed decision |
| --- | --- |
| Purchase orders — US-15 | OUT OF SCOPE |
| Goods receipt — US-16 | OUT OF SCOPE |
| Table reservations | OUT OF SCOPE |
| Customer self-ordering | OUT OF SCOPE |
| Payments and billing | OUT OF SCOPE |
| Delivery and courier tracking | OUT OF SCOPE |
| Delivered order status | OUT OF SCOPE |
| Third-party delivery integrations | OUT OF SCOPE |
| Supplier API integration | OUT OF SCOPE |
| Advanced analytics and accounting | OUT OF SCOPE |
| Multi-branch management | OUT OF SCOPE |
| Hardware stock sensing | OUT OF SCOPE |
| Automatic restoration of consumed ingredients | OUT OF SCOPE |

These exclusions preserve the established Sprint 3 boundaries
unless an explicit Final scope change is approved.

## 6. Staff Administration Decision

### 6.1 Existing Baseline

Staff authentication and server-side authorization
were included in Sprint 3.

Staff accounts and ORDER_LATE_CANCEL permissions
were provisioned through seed data.

Dynamic staff administration was excluded from the
Sprint 3 MVP and identified as potential Final functionality.

### 6.2 Confirmed Product Owner Scope

On 16 December 2026, the Product Owner selected the
reduced Manager-only staff administration scope,
following backend and frontend feasibility confirmations.

| Operation | Final scope decision |
| --- | --- |
| GET /users | In scope; Manager only |
| GET /users/{userId} | In scope; Manager only |
| PUT /users/{userId} | In scope; active status and ORDER_LATE_CANCEL only |
| POST /users | Out of scope; accounts remain seed-provisioned |
| Role changes | Out of scope |
| Password management | Out of scope |
| Physical account deletion | Out of scope |

The reduced scope limits security risk and avoids
account lifecycle functionality that cannot be adequately
verified within the remaining sprint capacity.

Sources: SRC-15, SRC-16, SRC-17, SRC-18, SRC-19.

### 6.3 Acceptance Conditions

- Staff operations enforce Manager authorization server-side.
- Existing Waiter, Chef and Manager roles remain unchanged.
- Invalid requests are rejected without unintended data changes.
- A Manager cannot deactivate their own account.
- The last active Manager cannot be deactivated, including under concurrent deactivation attempts.
- ORDER_LATE_CANCEL may only be assigned to a Waiter.
- Staff changes produce audit records containing the actor and old and new values.
- Account deactivation preserves historical audit references.
- Staff accounts are never physically deleted.
- Staff listing supports role and active filters and pagination.
- The UI displays appropriate 401, 403, 409 and 422 feedback.
- Staff flows support keyboard access and the agreed 375 px and 768 px layouts.
- Staff UI behavior follows the independently reviewed API contract.
- Account and permission changes must follow the agreed token enforcement policy.
- Unit, integration and applicable E2E tests verify approved flows.

The approved API 0.5.0 contract specifies enforcement on the
next request for deactivation and permission changes.

S4-15 PR #305 received Product Owner approval and was merged
into develop at revision `38d582c98950ea114d87b305cc66165fb91ef027`.

This confirms the API contract decision. Staff implementation,
runtime authorization verification and independent
S4-01 approval remain pending.

### 6.4 Decision Status

Product Owner decision: CONFIRMED on 16 December 2026.

- Technical Lead feasibility: confirmed in SRC-15.
- Frontend and integration feasibility: confirmed in SRC-16.
- Product Owner decision: recorded in SRC-17.
- QA feasibility and verification conditions: confirmed in SRC-19.
- Independent S4-01 formal approval: pending.
- Implementation and acceptance verification: pending.

S4-03, S4-15, S4-16 and S4-38 must align with this reduced scope.

S4-38 depends on the integration of the API contract,
staff backend and S4-03 form acceptance conditions.
The frontend owner reported a schedule risk if the required
backend and API changes merge later than 19 December.
The Scrum Master must coordinate any schedule adjustment.

## 7. Business Rules and Invariants

The following existing business rules must be preserved.

| Rule | Required behavior |
| --- | --- |
| BR-01 | Supported states: Pending, Preparing, Ready and Cancelled |
| BR-02 | Ingredient reservation is atomic |
| BR-03 | Available stock equals physical stock minus reserved stock |
| BR-04 | Pending orders reserve ingredients without deducting physical stock |
| BR-05 | Preparing consumes reservations and deducts physical stock exactly once |
| BR-06 | Ready causes no additional stock deduction |
| BR-07 | Pending cancellation releases reservations without deducting physical stock |
| BR-08 | Preparing or Ready cancellation requires elevated authorization and a reason |
| BR-09 | Late cancellation does not automatically restore consumed ingredients |
| BR-10 | Unauthorized operations and invalid transitions are rejected |
| BR-11 | Duplicate requests do not create duplicate inventory effects |
| BR-12 | Significant order and inventory operations are traceable |
| BR-13 | New ingredients begin with zero stock; opening stock uses a separate authorized INITIAL_STOCK adjustment |

Additional preservation conditions:

- Order creation remains restricted to authenticated Waiters.
- No additional order-creation permission is introduced implicitly.
- UI visibility does not replace server-side authorization.
- Existing order ingredient requirements preserve recipe snapshots.
- Concurrent valid operations must not produce negative available stock.
- Failed transactions must not leave partially committed state.
- Exceptional cancellation must preserve audit history.

## 8. NFR Targets and Verification Conditions

### 8.1 Performance Protocol

The proposed Final performance protocol retains
the existing NFR-01 and NFR-02 measurement baseline.

| Parameter | Proposed condition |
| --- | --- |
| Environment | Clean local Docker Compose stack |
| Load generator | k6 on the same machine |
| Concurrent users | 20 virtual users |
| Think time | 1 second |
| Warm-up | 1 minute, excluded from results |
| Measurement window | 5 minutes |
| GET /v1/orders | 40 percent |
| GET /v1/inventory | 40 percent |
| POST /v1/orders | 20 percent |
| Successful samples | Minimum 200 per endpoint |
| Read latency | p95 <= 2 seconds per endpoint |
| Order creation latency | p95 <= 3 seconds |
| Unexpected failures and timeouts | <= 1 percent of attempts |
| Request timeout | 10 seconds |
| Inventory invariant violations | Zero |

Verification conditions:

- Authenticate test users before measured requests.
- Use role-appropriate access tokens.
- Use a fresh Idempotency-Key for every new logical order.
- Provide sufficient stock for warm-up and measurement.
- Record tested commit SHA and environment details.
- Record CPU, RAM, OS and relevant software versions.
- Record database pool configuration.
- Report sample counts and p95 separately for each endpoint.
- Count unexpected failures and timeouts once per attempt.
- Verify inventory consistency before and after execution.
- Classify insufficient sample counts as inconclusive.
- Reconcile evidence against the final release revision.

### 8.2 DevOps Confirmation

On 15 December 2026, Emre Boz confirmed the
feasibility of the proposed NFR-01 and NFR-02 protocol
without changing its numerical targets.

The confirmation includes:

- Docker Compose from S4-29, using empty volumes.
- k6 execution on the same machine.
- Sufficient fixture stock for the expected order volume.
- Reporting the tested commit SHA before the final tag exists.
- Recording CPU, RAM and operating system.
- Preserving the existing backup and recovery targets.
- Separate unit-only coverage verification under S4-32.

The approximate order-volume estimate in the DevOps
response is a fixture-planning consideration, not a
measured performance result or fixed acceptance threshold.

Evidence: SRC-14.

The Technical Lead confirmed the unchanged NFR-01/02 targets
and inventory invariant checks on 16 December 2026 (SRC-15).

### QA Confirmation - 16 December 2026

Beyzanur Alpay confirmed the feasibility of the reduced Staff
scope and the proposed NFR verification protocol (SRC-19).

All numerical performance targets remain unchanged.

Additional agreed verification conditions:

- Use isolated and repeatable performance test data.
- Exclude login requests from measured endpoint metrics.
- Calculate latency separately for successful requests per endpoint.
- Require agreement before extending the fixed measurement window
  when sample counts are insufficient.
- Verify concurrent protection of the last active Manager.
- Verify audit consistency and denied-operation non-mutation.
- Verify backup recovery through an actual isolated database restore.
- Record backup age, recovery duration and consistency checks.
- Verify the minimum 50 percent unit-only line coverage separately
  from combined backend coverage.
- Reconcile earlier verification evidence with the Final revision.

The Scrum Master confirmed resolution of the QA feasibility
dependency in SRC-20.

Performance fixture capacity and workload reset strategy remain
implementation-planning activities under S4-25 (#300).

No performance run, restore result, coverage measurement or
Final acceptance result is claimed by this confirmation.

### 8.3 Remaining Non-Functional Requirements

| ID | Quality area | Proposed verification condition |
| --- | --- | --- |
| NFR-03 | Atomic transactions | Zero partial commits in tested failures |
| NFR-04 | Inventory consistency | Zero invariant violations |
| NFR-05 | Duplicate operation protection | One logical effect per repeated operation |
| NFR-06 | Authorization | Valid role cases pass; denied actions leave data unchanged |
| NFR-07 | Input validation | Invalid requests cause no unintended data changes |
| NFR-08 | Traceability | Required actor, timestamp and audit evidence available |
| NFR-09 | Operational feedback | Clear feedback for applicable successful and failed actions |
| NFR-10 | Role-appropriate UI | Approved role-specific flows operate correctly |
| NFR-11 | Modular design | Relevant responsibilities retain maintainable boundaries |
| NFR-12 | API consistency | Reviewed contract and implemented behavior agree |
| NFR-13 | Browser compatibility | Critical flows verified in agreed Chrome and Firefox versions |
| NFR-14 | Automated verification | Critical rules covered by tests; unit-only line coverage >= 50 percent |
| NFR-15 | Failure recovery | No partial state persists after failed transactions |
| NFR-16 | Backup and restore | RPO <= 24 hours; RTO <= 30 minutes |
| NFR-17 | Authentication and secrets | Secure password storage, token lifetime <= 1 hour and protected secrets |

Existing NFR obligations remain applicable.

Formal Final verification results must be recorded
under the relevant QA, DevOps and acceptance tasks.

QA recommends the Sonar way new-code quality gate (SRC-19).
The final gate and exception policy remain subject to QA and
DevOps coordination under S4-22 and S4-30.

No unexecuted test or unmeasured quality target
is represented as passed.

## 9. Sprint 3 Technical Follow-up Classification

The following observations were recorded in the
Sprint 3 supplementary architect feedback.

| Follow-up | Proposed treatment | Related tasks |
| --- | --- | --- |
| StockMovement ingredient name and unit | MUST — API and UI consistency | S4-15, S4-31, S4-37 |
| GET /inventory ordering | MUST — explicit contract behavior | S4-15, S4-31 |
| Authentication response headers | MUST — contract consistency | S4-15, S4-18 |
| PUT /recipes idempotency | MUST - reviewed same-current-content behavior, serialized updates and no unnecessary version creation; implementation verification pending | S4-15, S4-31 |
| Low-stock banner limited to visible page | MUST — global low-stock correctness | S4-37, S4-04 |
| Shared character-length validator | SHOULD — subject to technical assessment | S4-18, S4-20 |
| Separate idempotency cleanup module | SHOULD — maintainability | S4-17, S4-20 |

These are proposed classifications rather than verified
defect resolutions or additional approved task assignments.

Implementation ownership and API changes must be
coordinated with the relevant technical owners.

A SHOULD classification must not defer a confirmed
release-blocking correctness or security defect.

## 10. Mandatory Final Delivery Conditions

The Final planning baseline preserves:

- Updated requirements, backlog and traceability.
- Consistent architecture and API documentation.
- Single-command Docker startup.
- Automated unit, integration and E2E verification.
- Separate unit-only coverage evidence.
- Executed SonarQube analysis and technical debt reporting.
- Traceable release revision and delivery evidence.
- Presentation, live demonstration and individual defense.
- Individual contribution evidence.
- Independent QA and Product Owner acceptance.
- Final consistency audit and Microsoft Teams submission.

Delivery checkpoints follow the approved planning baseline:

| Checkpoint | Target |
| --- | --- |
| Feature freeze | 23 December, 20:00 |
| Release candidate verification | 24 December |
| Product acceptance and rehearsal | 25 December |
| Final technical evidence | 26 December, 12:00 |
| Final consistency audit | 26 December, 15:00 |
| Product Owner authorization | 26 December, 18:00 |
| Internal Teams submission | 26 December, 20:00 |
| Official deadline | 27 December, 23:59 |

All times are Turkiye time.

### 10.1 Final Delivery Responsibility Crosswalk

| Delivery requirement | Responsible tasks |
| --- | --- |
| Requirements, backlog and traceability | S4-02 (#267), S4-22 (#297) |
| Architecture and API consistency | S4-15 (#280), S4-18 (#288), S4-19 (#291) |
| Single-command Docker delivery | S4-29 (#270), S4-35 (#276) |
| Automated integration and E2E evidence | S4-23 (#298), S4-24 (#299), S4-27 (#302), S4-32 (#273) |
| Separate unit-only coverage | S4-32 (#273), S4-27 (#302) |
| Performance verification | S4-25 (#300) |
| SonarQube and technical debt reporting | S4-30 (#271), S4-33 (#274) |
| Final release revision and assets | S4-34 (#275) |
| Presentation, demonstration and defense | S4-06 (#287), S4-12 (#268), S4-21 (#294), S4-28 (#303), S4-35 (#276), S4-42 (#262) |
| Individual contribution and consistency audit | S4-13 (#277) |
| QA and Product Owner acceptance | S4-26 (#301), S4-05 (#285) |
| Submission authorization and Teams delivery | S4-07 (#289), S4-14 (#279) |

The delivery conditions are mapped to the approved Final
task register (SRC-10). This crosswalk identifies planned
responsibilities, not completed delivery evidence.

## 11. Centralized Decision Register

| Decision | Subject | Proposed outcome | Source | Status | Affected tasks |
| --- | --- | --- | --- | --- | --- |
| S4-D01 | Existing product baseline | Preserve FR-01–14 and BR-01–13 | SRC-01–07 | Existing baseline | S4-02, S4-04, S4-05 |
| S4-D02 | Staff administration | Reduced Manager-only listing, active status and Waiter permission management | SRC-15, SRC-16, SRC-17, SRC-18, SRC-19 | PO and QA feasibility confirmed; API contract merged; independent review pending | S4-02, S4-03, S4-15, S4-16, S4-38 |
| S4-D03 | Performance protocol | Retain existing NFR-01/02 targets | SRC-03, SRC-08, SRC-14, SRC-15, SRC-19 | Technical Lead, DevOps and QA confirmed; execution pending | S4-22, S4-25 |
| S4-D04 | Procurement and reservations | Preserve existing exclusions | SRC-01, SRC-02 | Proposed | S4-02, S4-15 |
| S4-D05 | Final functional improvements | Prioritize approved operational improvements | SRC-05, SRC-10 | Proposed | S4-03, S4-17, S4-18, S4-31, S4-36, S4-37 |
| S4-D06 | Refactoring | SHOULD unless necessary for mandatory correctness | SRC-05, SRC-13 | Proposed | S4-18, S4-20, S4-40 |
| S4-D07 | Backup and recovery | Retain existing RPO and RTO targets | SRC-03, SRC-14, SRC-19 | DevOps and QA targets confirmed; restore verification pending | S4-22, S4-29, S4-35 |
| S4-D08 | Unit-only verification | Preserve separate >= 50 percent line coverage | SRC-03, SRC-07, SRC-14, SRC-19 | Requirement reaffirmed by QA; Final verification pending | S4-22, S4-27, S4-32 |
| S4-D09 | Release conditions | Preserve mandatory Final delivery evidence | SRC-09–12, SRC-19 | Planning baseline; QA verification scope confirmed | S4-05, S4-07, S4-13, S4-14, S4-26, S4-34 |

### 11.1 Decision Ownership and Rationale

The Product Owner owns scope and prioritization decisions.

The Technical Lead confirms API, architectural and
security feasibility.

The QA Engineer confirms verification conditions and
acceptance measurement feasibility.

The DevOps Engineer confirms infrastructure,
deployment and operational measurement conditions.

The Implementation and Integration Engineer confirms
frontend and integration feasibility.

The Scrum Master records coordination, dependencies,
capacity risks and agreed schedule adjustments.

### 11.2 Confirmation Register

| Participant | Required input | Current evidence |
| --- | --- | --- |
| Burcu Ucuk | Reduced Staff scope decision and priority proposal | Recorded in SRC-13 and SRC-17 |
| Ayse Dural | Staff backend, API, security and NFR feasibility | Confirmed in SRC-15; formal review pending |
| Tugce Cevik | Staff UI and integration feasibility | Confirmed in SRC-16 |
| Emre Boz | NFR environment and DevOps feasibility | Confirmed in SRC-14 |
| Beyzanur Alpay | QA protocol and verification conditions | Confirmed in SRC-19 |
| Bilgesu Nacak | Planning and decision coordination | QA dependency reconciled in SRC-20 |

Unreceived feedback must not be represented as approval.

## 12. Downstream Task Impact

| Task | Required S4-01 output |
| --- | --- |
| S4-02 | Approved scope and requirement priorities |
| S4-03 | Staff scope and form acceptance conditions |
| S4-11 | Approved demo scope and fixture requirements |
| S4-15 | Approved API scope and contract decisions |
| S4-16 | Staff administration and authorization decisions |
| S4-22 | Approved NFR and acceptance conditions |
| S4-25 | Confirmed performance verification protocol |
| S4-29 | Final scope compatibility conditions |
| S4-36 | Approved Waiter workflow improvements |
| S4-38 | Approved Staff UI scope |

Dependent preparation may proceed with documented
assumptions where permitted by the planning baseline.

Dependent final acceptance requires verified inputs.

No downstream task is closed by this document.

## 13. Verification and Approval Status

| S4-01 criterion | Draft status |
| --- | --- |
| Source review and classification | Initial review recorded |
| Final scope, priorities and Staff decision | Staff decision recorded; full scope review pending |
| Existing business-rule preservation | Documented |
| NFR targets and verification responsibilities | Feasibility confirmed by Technical Lead, DevOps and QA |
| Centralized decision register | Draft established |
| Supporting evidence and independent approval | Evidence linked; formal independent approval pending |

### Outstanding Activities

- Reconcile the confirmed reduced Staff administration scope with downstream tasks.
- Preserve QA-confirmed conditions during downstream verification.
- Reconcile proposed technical follow-up classifications.
- Update decision approval states using attributable evidence.
- Verify actual Final deliverables through the assigned tasks in Section 10.1.
- Reconcile affected downstream tasks.
- Complete independent Technical Lead review.
- Verify applicable CI and the exact reviewed revision.

### Current Decision

REVIEW CANDIDATE — Reduced Staff scope and QA feasibility confirmed; independent formal scope approval pending.

No Final implementation, performance result,
product acceptance or submission authorization
is asserted by this document.

Sprint 3 historical records and release evidence
remain unchanged.
