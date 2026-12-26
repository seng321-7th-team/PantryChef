# PantryChef - Final Requirements Freeze and Change Control

**Course:** BM321 - Software Engineering
**Team:** Team 7
**Owner:** Burcu Ucuk
**Reviewer:** Bilgesu Nacak
**Task:** S4-02 - #267
**Version:** 1.0
**Date:** 21 December 2026
**Status:** APPROVED - Final requirements freeze established.

## 1. Purpose

Establish the candidate Final requirements baseline, source
traceability, approval conditions and Product Owner change
control procedure.

This document records Product Owner freeze authorization.
Independent approval was obtained on 21 December 2026.
It does not confirm implementation completion or product acceptance.

## 2. Source Baselines

| Source | Revision or reference |
| --- | --- |
| Initial develop baseline | 6c6b164 |
| Scope integration baseline | c9472a12b39a9e72cc174922f7f864d6345e3983 |
| Historical Sprint 3 release | sprint-3 |
| Sprint 3 release commit | 67f488acf0f612342e2ba98a01d5db366b6b9a6d |
| Approved Final scope register | PR #304 - merged; independent Technical Lead approval obtained |
| Approved scope register revision | 7079380 |
| Scope decision issue | #265 |
| Approved API 0.5.0 contract | PR #305 - merged at 38d582c98950ea114d87b305cc66165fb91ef027 |
| Requirements freeze issue | #267 |

The API 0.5.0 contract is approved and integrated into develop.
The S4-01 scope register received independent Technical Lead approval
on 17 December 2026 and was merged into develop through PR #304.
Issue #265 is closed. QA feasibility is confirmed in SRC-19.

## 3. Requirements Baseline Artifacts

| Artifact | Reference |
| --- | --- |
| Software Requirements Specification | [SRS](srs.md) |
| Functional and Non-Functional Requirements | [FR/NFR](non-functional-requirements.md) |
| Product Backlog | [Backlog](product-backlog.md) |
| Final Requirements Traceability | [Traceability matrix](testing/sprint4-requirements-traceability.md) |
| Approved scope decision | [Issue #265](https://github.com/seng321-7th-team/PantryChef/issues/265) |
| API contract | [PR #305](https://github.com/seng321-7th-team/PantryChef/pull/305) |

## 4. Proposed Baseline Reconciliation

| Category | Candidate baseline |
| --- | --- |
| Existing functional requirements | FR-01 through FR-14 preserved |
| Additional functional requirements | FR-15 through FR-17 |
| Existing in-scope user stories | US-01 through US-14 |
| Additional user stories | US-17 through US-19 |
| Excluded historical user stories | US-15 and US-16 |
| Non-functional requirements | NFR-01 through NFR-17 preserved |
| Business rules | BR-01 through BR-13 preserved |
| New planned verification cases | S4-RTC-01 through S4-RTC-16 |

There are 17 candidate functional requirements and 17 in-scope
user stories. Existing story identifiers and estimates remain
unchanged.

### 4.1 Team Story Point Reconciliation

Team reconciliation was completed on 20 December 2026.

| User story | Confirmed estimate |
| --- | --- |
| US-17 - Staff Administration | 8 SP |
| US-18 - Dedicated Waiter Orders | 5 SP |
| US-19 - Retry and Recovery | 5 SP |
| Total new story estimates | 18 SP |

| Team member | Confirmation evidence |
| --- | --- |
| Burcu Ucuk | [Product Owner confirmation](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7816637113) |
| Bilgesu Nacak | [Scrum Master acknowledgement](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7817040965) |
| Emre Boz | [DevOps confirmation](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7818974173) |
| Tugce Cevik | [Frontend confirmation](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7870539500) |
| Beyzanur Alpay | [QA confirmation](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7875011539) |
| Ayse Dural | [Technical Lead confirmation](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7890850281) |

The Scrum Master confirmed completion of all six acknowledgements
in [Issue #267](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7891145691).

These estimates concern the Product Backlog only. Existing
Sprint 4 task estimates, assignments and individual workload
points remain unchanged. Estimate reconciliation is not formal
requirements approval or product acceptance.

## 5. ADR-001 Source Verification

### 5.1 Recorded Technology Decision

[ADR-001](architecture/architecture-decisions.md#adr-001-technology-stack)
records an Accepted team technology choice reported by the
Technical Lead:

- React and TypeScript frontend.
- NestJS and TypeScript backend.
- PostgreSQL relational database.
- REST API communication under /v1.

### 5.2 Repository Evidence

The following files were examined at develop revision 6c6b164.

| Source | Finding |
| --- | --- |
| architecture/architecture-decisions.md | ADR-001 records the Accepted technology selection. ADR-012 records version decisions. |
| frontend/package.json | React 19.3.1 dependency confirms the frontend technology. |
| backend/package.json | NestJS core 12.6.3 confirms the backend technology. |
| docker-compose.yml | PostgreSQL image postgres:18.7 confirms the database technology. |
| architecture/infrastructure-requirements.md | Architecture and deployment descriptions match the selected stack. |
| [PR #228](https://github.com/seng321-7th-team/PantryChef/pull/228) | C4 architecture update and DevOps review corroborate the implemented technology stack and pinned versions. |

Result: Repository technology alignment VERIFIED.

This is a documentary consistency check. It does not replace
runtime verification.

### 5.3 Original Decision Source

ADR-001 states that the team technology decision was reported
by the Technical Lead, but the originating meeting record
was not yet documented under S2-08.

The following sources were examined:

- [Sprint 1 meeting notes](sprint1-meeting-notes.md).
- [Sprint 2 meeting notes](sprint2-meeting-notes.md).
- [S2-08 issue #42](https://github.com/seng321-7th-team/PantryChef/issues/42).
- [Sprint 3 meeting notes](sprint3-meeting-notes.md).
- [Architecture PR #228](https://github.com/seng321-7th-team/PantryChef/pull/228).

No originating technology-selection meeting decision was
identified in the examined evidence.

Sprint 3 meeting notes explicitly record the ADR-001 source
confirmation follow-up.

| Verification item | Result |
| --- | --- |
| ADR-001 recorded decision | Verified |
| Repository stack alignment | Verified |
| Original decision date and communication record | Not available; historical source limitation confirmed by Technical Lead |
| Original participants and agreement evidence | Not available in the examined historical records |

The missing historical source is a decision-traceability gap,
not evidence that the selected technology is incorrect.

### 5.4 Confirmed Historical Source Limitation

On 20 December 2026, the Technical Lead confirmed that the
original technology-selection decision was not recorded in
the Sprint 1 or Sprint 2 meeting notes.

The historical technology decision remains as recorded in
ADR-001. Exact technology versions remain documented in ADR-012.

- [Technical Lead confirmation](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7890850281).
- [Scrum Master reconciliation](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7891145691).

The Scrum Master requested the Technical Lead to reconcile the
outdated meeting-record reference in ADR-001 separately while
preserving the original technology decision.

No historical meeting date, attendance, participant statement
or unanimous agreement is reconstructed without evidence.

Source verification is reconciled with an explicitly confirmed
documentation limitation. The original source has not been
recovered. Independent S4-02 approval has been obtained.

## 6. Requirements Change Control

After the authorized Final requirements freeze:

1. Record each proposed change in a GitHub issue or decision record.
2. Identify the affected FR, NFR, US and business rules.
3. Evaluate scope, dependencies, effort, security and release impact.
4. Obtain Technical Lead and QA input where applicable.
5. Record the Product Owner decision as approved, rejected or deferred.
6. Update all affected requirements, backlog and traceability artifacts.
7. Obtain independent review and applicable CI evidence.
8. Preserve the prior decision and revision history.

Critical correctness and security defects must be evaluated
before the release. Optional enhancements must not bypass
the approved scope or feature freeze.

## 7. Change Record Template

| Field | Required information |
| --- | --- |
| Change ID | Unique identifier |
| Requested change | Description and source |
| Affected requirements | FR / NFR / US / BR identifiers |
| Rationale | Business or technical justification |
| Impact | Effort, security, dependencies and schedule |
| Decision | Approved / Rejected / Deferred |
| Approval evidence | Product Owner and relevant review references |
| Implementation | Responsible issue and PR |
| Verification | Planned or executed evidence, clearly distinguished |

## 8. Freeze Authorization Gates

| Gate | Status |
| --- | --- |
| S4-01 formal scope approval | Complete - PR #304 merged; #265 closed |
| Reduced Staff scope reconciliation | Aligned with approved S4-01 scope and API 0.5.0 |
| SRS, FR/NFR and backlog alignment | Approved through PR #310 |
| Functional and NFR traceability | Approved through PR #310 |
| API contract reconciliation | API 0.5.0 remains the merged baseline. S4-18 completed; reservation read operations confirmed outside Final scope. API 0.5.1 metadata clarification proposed in PR #335, not yet merged |
| QA test mapping reconciliation | S4-22 approved and merged; FR-05 and US-19 mappings corrected; reservation coverage confirmed by QA and Technical Lead on 21 December. QA documentation reconciliation merged through PR #325 at a09b74b; independent S4-02 approval obtained; Final test execution remains separate |
| Final Figma alignment | Document assessment and PO disposition recorded; independent S4-02 approval obtained; runtime verification assigned to S4-04 |
| ADR-001 source reconciliation | Historical source limitation confirmed on 20 December; original source unavailable; ADR reference correction separately assigned to Technical Lead |
| Team story point reconciliation | Complete - 6/6 acknowledgements; US-17 8 SP, US-18 5 SP, US-19 5 SP |
| S4-31 technical verification | Completed through PR #313 (efa0555); Final regression pending |
| Applicable CI verification | CI #932 passed for dc9773f; post-merge CI #933 passed for 89d1a85 |
| Independent S4-02 review | APPROVED by Bilgesu Nacak on 21 December 2026; reviewed revision dc9773f |
| Product Owner freeze authorization | Authorized on 21 December 2026 for v0.7 (4f8a5b9); [approval evidence](https://github.com/seng321-7th-team/PantryChef/pull/310#issuecomment-7923734655); independent approval obtained and baseline merged through PR #310 |

### 8.1 Final Design Reference Decision

On 17 December 2026, the frontend owner reported the design
coverage and gaps for FR-15 through FR-17 and US-17 through US-19.

The Product Owner agreed to retain existing Figma frames as
reference designs and explicitly document the differences.

- [Frontend assessment](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7815578964).
- [Product Owner decision](https://github.com/seng321-7th-team/PantryChef/issues/267#issuecomment-7815722608).
- [Requirements traceability and design gap register](testing/sprint4-requirements-traceability.md#62-final-figma-reference-reconciliation).

The assessment was based on repository documentation, not a
new inspection of the live Figma file.

No approved requirement, business rule or acceptance criterion
is removed by this decision. Actual UI behavior and remaining
design differences must be independently assessed under
S4-04 (#282).

Any mandatory design deliverable identified during reconciliation
must be addressed. Product Owner authorization is recorded.
Formal requirements freeze and independent approval are complete.

### 8.2 Reservation Read Operations Scope Decision

The Technical Lead and QA confirmed on 21 December 2026
that GET /reservations and GET /reservations/{reservationId}
are planned, unimplemented operations outside the Final scope.

The existing atomic reservation business rules remain mandatory.

The confirmed A02, A10 and Q01 coverage disposition is recorded
in the [Final traceability matrix](testing/sprint4-requirements-traceability.md).

- [Technical Lead confirmation](https://github.com/seng321-7th-team/PantryChef/pull/310#issuecomment-7908455770).
- [QA confirmation](https://github.com/seng321-7th-team/PantryChef/pull/310#issuecomment-7922447483).
- [Proposed API 0.5.1 clarification](https://github.com/seng321-7th-team/PantryChef/pull/335).

This reconciliation does not waive mandatory reservation,
inventory, authorization, concurrency or audit verification.

Product Owner authorization and independent approval are recorded.

## 9. Final Requirements Decision

**Current decision:** APPROVED - FINAL REQUIREMENTS BASELINE FROZEN.

On 21 December 2026, Burcu Ucuk authorized the reconciled
requirements baseline v0.7 (4f8a5b9) for freeze, subject to
independent S4-02 review by Bilgesu Nacak.

Authorization evidence: [Product Owner decision](https://github.com/seng321-7th-team/PantryChef/pull/310#issuecomment-7923734655).

Version 0.8 records this authorization and the merged QA
documentation reconciliation through PR #325 (a09b74b).

Independent reviewer Bilgesu Nacak approved v0.8 (dc9773f)
on 21 December 2026.

- [Independent approval](https://github.com/seng321-7th-team/PantryChef/pull/310#pullrequestreview-6447194818)
- [Merged requirements baseline](https://github.com/seng321-7th-team/PantryChef/pull/310): 89d1a85
- Pre-merge CI: #932 PASS.
- [Post-merge CI #933](https://github.com/seng321-7th-team/PantryChef/actions/runs/50882342928): PASS.

Version 1.0 records the completed requirements freeze.
Final implementation, product acceptance and release approval
remain separate activities.
Subsequent requirements changes must follow the documented
Product Owner change-control procedure.

The approved revision, date, reviewer and Product Owner
decision must be recorded at authorization time.

Historical Sprint 3 decisions, release references and
verification results remain unchanged.
