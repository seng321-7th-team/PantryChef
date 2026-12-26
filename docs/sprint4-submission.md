# PantryChef — Final Submission Package

## 1. Project Information

| Field | Value |
| --- | --- |
| Course | BM321 — Software Engineering |
| Project | PantryChef |
| Team | Team 7 |
| Sprint | Sprint 4 — Final Project Delivery |
| Document version | 0.4 — Independent review follow-up |
| Last updated | December 26, 2026 |
| Document status | Draft — NOT READY FOR SUBMISSION |
| Owner | Bilgesu Nacak |
| Reviewer | Burcu Ucuk |
| Related task | S4-14 (#279) |
| Official deadline | December 27, 2026, 23:59 TRT |
| Internal submission target | December 26, 2026, 20:00 TRT |
| Submission platform | Microsoft Teams |
| Repository | https://github.com/seng321-7th-team/PantryChef |

## 2. Team Members and Responsibilities

| Member | Role |
| --- | --- |
| Burcu Ucuk | Product Owner & Requirements Engineer |
| Bilgesu Nacak | Scrum Master & Agile Process Coach |
| Ayse Dural | Lead Software Architect & Technical Lead |
| Beyzanur Alpay | QA & Test Automation Engineer |
| Emre Boz | DevOps and CI/CD |
| Tugce Cevik | Implementation & Integration Engineer |

The approved allocation contains 42 tasks, seven tasks
and seven primary review responsibilities per member.

## 3. Product Scope

PantryChef integrates restaurant inventory, recipes,
order management and role-based operational workflows.

The Final scope preserves the Sprint 3 baseline and adds:

- Reduced Manager-only Staff administration.
- Dedicated Waiter Orders interface.
- Safe recovery from uncertain order submission.
- Global low-stock monitoring and stock history improvements.
- Integrated technical quality and deployment improvements.

Procurement, Staff account creation and other explicitly
excluded functionality remain outside the approved scope.

Sources:

- [Scope decision register](sprint4-scope-decision-register.md)
- [Requirements freeze](sprint4-requirements-freeze.md)
- [Product backlog](product-backlog.md)
- [Requirements traceability](testing/sprint4-requirements-traceability.md)

## 4. Application and Docker Delivery

The application uses a React frontend, NestJS API,
PostgreSQL and Docker Compose.

The current repository README documents startup:

    docker compose up -d

The default web address is http://localhost/.

The exact Final release startup, clean-machine verification,
persistence, recovery and fixture instructions must be
reconciled before submission.

- [Repository README](../README.md)
- [Final demo fixtures](sprint4-demo-fixtures.md)
- [Docker delivery task #270](https://github.com/seng321-7th-team/PantryChef/issues/270)
- [Operational verification task #276](https://github.com/seng321-7th-team/PantryChef/issues/276)

The Final README update was merged through PR #357
at revision 9b2834b.

The operational backup trial documentation was merged
through PR #360 at revision ac58737.

The December 25 team rehearsal used Docker Compose
with an isolated jury demonstration database.

The presenter confirmed a clean checkout and images
built from rehearsal revision 9b2834b.

The jury fixture loader reported PASS.

This is rehearsal environment evidence, not a
substitute for exact Final release startup verification.

- https://github.com/seng321-7th-team/PantryChef/pull/357
- https://github.com/seng321-7th-team/PantryChef/pull/360
- https://github.com/seng321-7th-team/PantryChef/commit/2ea49c5

No public deployment or successful exact Final
release startup is asserted.

## 5. Technical Quality Evidence

Preliminary develop revision:
76b9f802208d3cffdb9228eb0e9c50d49b4da9a9.

CI #961: eight successful jobs.

This is interim evidence, not the Final release identity.

December 25 develop checkpoint:

fc4cb473b1877a3e9b19379530faeed485b9d18f.

Designated release candidate:

433090b5889fe8b30b52ea3088033ca9344c2582.

Final Test Reports and Traceability Index PR #345
merged into develop at fc4cb47.

The SonarQube report export implementation PR #351
was merged at c1ab597.

These integrations establish evidence availability
and preparation progress, not formal Final acceptance.

- https://github.com/seng321-7th-team/PantryChef/pull/345
- https://github.com/seng321-7th-team/PantryChef/pull/351
- https://github.com/seng321-7th-team/PantryChef/commit/fc4cb47
- https://github.com/seng321-7th-team/PantryChef/commit/433090b

| Evidence | Final verification |
| --- | --- |
| Backend unit-only coverage | Pending exact-SHA reconciliation |
| PostgreSQL integration reports | Final report index merged; exact release reconciliation pending |
| Chromium and Firefox E2E reports | E2E evidence and Final report index merged; exact release reconciliation pending |
| Formal performance evidence | Pending Final applicability reconciliation |
| SonarQube and technical debt report | Export implementation merged; Final report reconciliation pending |
| RC quality gate | QA HOLD; PR #344 at ecf11df |
| Product Owner acceptance | PR #358 v0.4 at d075d9d; independent acceptance pending |

Sources:

- https://github.com/seng321-7th-team/PantryChef/actions/runs/51122002607
- https://github.com/seng321-7th-team/PantryChef/issues/301
- https://github.com/seng321-7th-team/PantryChef/issues/302
- https://github.com/seng321-7th-team/PantryChef/issues/274

## 6. Architecture and Technical Documentation

Final architecture diagrams, UML, ER, ADRs,
API contract and deployment documentation must be
reconciled with the submitted revision.

- https://github.com/seng321-7th-team/PantryChef/issues/291
- https://github.com/seng321-7th-team/PantryChef/pull/335
- https://github.com/seng321-7th-team/PantryChef/issues/294

Architecture defense PR #341 was merged at a867e7f.

Integration defense PR #355 was merged at 4fe7726.

Both provide supporting documentation for jury
preparation and technical explanation.

Exact submitted revision reconciliation remains pending.

- https://github.com/seng321-7th-team/PantryChef/pull/341
- https://github.com/seng321-7th-team/PantryChef/pull/355

## 7. Individual Contribution and Agile Evidence

- [Sprint 4 task register](sprint4-task-register.md)
- [Meeting and decision evidence](https://github.com/seng321-7th-team/PantryChef/pull/290)
- [Progress and impediment records](https://github.com/seng321-7th-team/PantryChef/pull/293)
- [Consistency and contribution audit](https://github.com/seng321-7th-team/PantryChef/pull/349)

The consolidated individual contribution register
covering all four sprints was merged through PR #359
at revision 26494fa.

- [Individual contribution register](../CONTRIBUTIONS.md)
- https://github.com/seng321-7th-team/PantryChef/pull/359
- https://github.com/seng321-7th-team/PantryChef/commit/26494fa

The December 25 consistency audit recorded:

| Audit control | Recorded result |
| --- | --- |
| Official Final tasks | 42/42 |
| Closed issues | 28 |
| Open issues | 14 |
| Closed issue checklist completeness | 28/28 |
| Board Todo | 0 |
| Board In Progress | 14 |
| Board Done | 28 |
| Issue-to-Board status discrepancies | 0 |

These values represent the December 25 audit
checkpoint, not a continuously refreshed Board state.

Individual contribution integration is complete.
The full S4-13 consistency audit and independent
approval remain in progress.

Updated coordination evidence:

| Task | Revision | Recorded evidence |
| --- | --- | --- |
| S4-09 | 0444612 | Meeting decisions and technical confirmation |
| S4-10 | 92af509 | Progress, impediments and runtime reconciliation |
| S4-12 | 2ea49c5 | Jury runbook v0.8 |
| S4-13 | a112523 | Consistency audit and runtime verification |

These revisions were pushed to their respective
feature branches. They are not represented as merged
Final release documentation.

## 8. Jury Demonstration and Defense

- [Jury runbook](https://github.com/seng321-7th-team/PantryChef/pull/327)
- Internal rehearsal: completed on December 25, 2026.
- Actual meeting: 16:00-17:30 TRT via Microsoft Teams.
- Duration: 90 minutes.
- Attendance: 6/6.
- Individual presentation rehearsals: 6/6 completed.
- Core live demo scenarios: 3/3 reported PASS.
- Meeting recording: captured.
- Live demonstration presenter: Tugce Cevik.
- Actual jury presentation: not yet completed.

### 8.1 Rehearsal Runtime and Fixture Evidence

| Control | Presenter-confirmed result |
| --- | --- |
| Rehearsal revision | 9b2834ba202d19e869d00b7173af8b89676d743f |
| Runtime | Docker Compose |
| Working tree | Clean, detached HEAD |
| Database | pantrychef_s4_jury_demo |
| Web port | 8088 |
| Order mode | HTTP |
| Fresh database preparation | 15:33 TRT |
| Jury fixture loader | PASS |
| Initial accounts | 6 |
| Initial ingredients | 54 |
| Initial Tomato stock (physical/reserved/available) | 1000/0/1000 g |
| Initial orders | 0 |

| Scenario | Reported actual outcome | Time (TRT) |
| --- | --- | --- |
| A | Order #1 reached READY | 16:58 |
| B | Order #2 cancelled while PENDING; ORDER_CANCELLED | 17:01 |
| C | Order #3 cancelled while PREPARING; ORDER_LATE_CANCELLED | 17:03 |

Independent Git comparison between the designated RC
433090b and rehearsal revision 9b2834b returned
37 changed files, 1391 text insertions and 22 deletions.

All differences were restricted to documentation
and screenshot evidence.

No tracked application source, Docker configuration
or migration changes were identified.

The tracked application source comparison passed.
The two commit identities remain distinct.

Detailed actual per-step and final stock measurements,
Docker image digest equivalence and formal exact-RC
acceptance are not established by this comparison.

### 8.2 Rehearsal Findings and Decisions

The ORDER_LATE_CANCELLED audit entry became visible
after navigating away from and returning to the page.

The team considered the observed refresh behavior
non-blocking for the current operational use case.

No immediate implementation change was requested.

This is not a claim that automatic refresh behavior
was technically corrected or formally accepted by QA.

The team considered the interface appropriate for
the approved Final scope.

Revenue tracking, extended financial reporting,
enhanced price presentation and restaurant-specific
customization remain future enhancement opportunities.

All six members agreed to prepare concise individual
jury presentations covering their four-sprint contributions.

Bilgesu's earlier individual macOS dry run and
screenshot-supported PDF guide remain separate
supporting evidence from the official team rehearsal.

The Teams recording is internal supporting evidence,
not an independently verified Final fallback video.

- https://github.com/seng321-7th-team/PantryChef/commit/0444612
- https://github.com/seng321-7th-team/PantryChef/commit/92af509
- https://github.com/seng321-7th-team/PantryChef/commit/2ea49c5
- https://github.com/seng321-7th-team/PantryChef/commit/a112523

Individual defense materials and attributable feedback
must be reconciled before submission.

## 9. Final Release and Consistency Audit

| Item | Status |
| --- | --- |
| Final release tag | Pending |
| Exact release commit SHA | Pending |
| Verified source archive | Pending |
| Evidence archives and checksums | Pending |
| S4-13 consistency audit | Pre-release audit approved and merged through PR #349; post-tag reconciliation pending |
| S4-07 Product Owner authorization | Pending |

The release integration candidate is tracked in PR #356.

The designated RC, rehearsal revision, current develop
checkpoint and eventual Final release SHA must be
recorded as distinct identities.

- https://github.com/seng321-7th-team/PantryChef/pull/356
- https://github.com/seng321-7th-team/PantryChef/pull/344
- https://github.com/seng321-7th-team/PantryChef/pull/354
- https://github.com/seng321-7th-team/PantryChef/pull/358

Historical Sprint 1–3 artifacts and release tags
must remain unchanged.

## 10. Submission Readiness Checklist

- [ ] Team information and responsibilities verified.
- [ ] Final release tag and exact SHA verified.
- [ ] Functional application and Docker delivery verified.
- [ ] Integration and E2E reports included.
- [ ] Unit coverage and successful CI evidence included.
- [ ] SonarQube and technical debt reports included.
- [ ] Architecture and technical documents reconciled.
- [ ] All six individual contribution records included.
- [ ] Issue, PR, review and comment links verified.
- [ ] Agile coordination and retrospective records included.
- [ ] Jury preparation and actual presentation status verified.
- [ ] Applicable running system links verified.
- [ ] Final consistency audit findings reconciled.
- [ ] Submission files and evidence integrity verified.
- [ ] Independent Product Owner authorization obtained.
- [ ] Microsoft Teams submission completed and recorded.

## 11. Microsoft Teams Submission Confirmation

| Field | Status |
| --- | --- |
| Final package | v0.4 preparation draft; not authorized for submission |
| Product Owner authorization | Pending |
| Submitted by | Pending |
| Actual submission date and time | Pending |
| Teams confirmation evidence | Pending |

Current decision: NOT READY FOR SUBMISSION.

This preparation draft does not establish Final acceptance,
release authorization or completed Microsoft Teams submission.

## 12. December 25 Submission Readiness Checkpoint

### 12.1 Integrated Supporting Evidence

| Deliverable | PR | Merge revision |
| --- | --- | --- |
| Final architecture defense | #341 | a867e7f |
| Final UI smoke record and user guide | #342 | 4d762fc |
| Product Owner demo and defense | #348 | d836958 |
| SonarQube report export implementation | #351 | c1ab597 |
| Operational backup trial documentation | #360 | ac58737 |
| Integration defense notes | #355 | 4fe7726 |
| Four-sprint contribution register | #359 | 26494fa |
| Final README | #357 | 9b2834b |
| Final Test Reports and Traceability Index | #345 | fc4cb47 |

Merged supporting documentation does not independently
establish issue closure or Final release acceptance.

### 12.2 Coordination Documentation

| Task | PR | Updated branch revision |
| --- | --- | --- |
| S4-09 | #290 | 044461240a031619253283d9b8b14c15926fdea9 |
| S4-10 | #293 | 92af5090445fb6860e0b181689ef42163be7190c |
| S4-12 | #327 | 2ea49c5cb4a2b4b05abc14eca13d0706cd829eba |
| S4-13 | #349 | a112523c429b87c8215546062a577a21a5f9fbdd |

The coordination updates were pushed and their local
and remote revision identities were reconciled.

Independent reviews, current CI results and eventual
integration remain separate verification activities.

### 12.3 Outstanding Submission Dependencies

| Dependency | Responsible role | Recorded status |
| --- | --- | --- |
| Exact RC quality gate | QA Lead | Formal acceptance not yet verified |
| Final Product Owner acceptance | Product Owner | Not yet verified |
| SonarQube report reconciliation | DevOps / Technical Lead | Final evidence pending |
| Detailed rehearsal measurements | Implementation / QA | Supporting evidence pending |
| Final consistency audit | Scrum Master / independent reviewer | In progress |
| Coordination documentation integration | Assigned reviewers | Independent approvals pending |
| Final release integration and tag | DevOps | Authorization and verification pending |
| Source and evidence archive integrity | DevOps / Scrum Master | Pending |
| Final submission package approval | Product Owner | Pending |
| Microsoft Teams submission | Scrum Master / Product Owner | Not performed |

The latest live PR and quality-gate states must be
rechecked before release and submission decisions.

### 12.4 Submission Preparation Schedule

| Target | Planned activity |
| --- | --- |
| December 26, 12:00 TRT | Collect remaining team evidence |
| December 26, 15:00 TRT | Complete consistency audit and reconciliation |
| December 26, 18:00 TRT | Product Owner package review and authorization |
| December 26, 20:00 TRT | Internal submission target |
| December 27, 23:59 TRT | Official submission deadline |

These are planning targets, not completed milestones.

### 12.5 Checklist and Authorization Control

The sixteen submission checklist items in Section 10
remain subject to final evidence reconciliation.

No checklist item is marked complete solely because
a supporting document was merged or a rehearsal
scenario was reported successful.

The submission checklist must be reconciled against
the exact authorized Final package before closure.

No private recording links, credentials or secrets
are included in this document.

Current decision: NOT READY FOR SUBMISSION.

The December 25 preparation update establishes
documented progress, not formal Final acceptance,
release authorization or completed submission.

## 13. Revision History

| Version | Date | Description |
| --- | --- | --- |
| 0.1 | December 22, 2026 | Preliminary Final submission package and checklist |
| 0.2 | December 25, 2026 | Reconcile rehearsal, contribution register, consistency audit, integrated evidence and submission dependencies |
| 0.3 | December 26, 2026 | Reconcile independent review findings and all 16 submission controls |
| 0.4 | December 26, 2026 | Incorporate PO acceptance v0.4, Q02 evidence, outstanding quantity-limit finding, approved runbook v0.10 and updated coordination records |

## 14. December 26 — Independent Submission Review Reconciliation

### 14.1 Submission Checklist Assessment

| ID | Submission control | Current assessment |
| --- | --- | --- |
| AC-01 | Team information and responsibilities | Documented in Sections 1-2 and the task register |
| AC-02 | Final tag and exact SHA | Pending authorized release |
| AC-03 | Functional application and Docker delivery | README and RC trial evidence available; exact Final verification pending |
| AC-04 | Integration and E2E reports | PR #345 merged; Final SHA reconciliation pending |
| AC-05 | Unit coverage and CI | RC evidence available; exact Final CI pending |
| AC-06 | SonarQube and technical debt | Export implementation merged; PR #354 and Final analysis pending |
| AC-07 | Architecture and technical documentation | PRs #335 and #341 merged; exact Final reconciliation pending |
| AC-08 | Individual contributions | All six members covered by merged PR #359 |
| AC-09 | Issue, PR and review evidence | S4-13 evidence index updated; final link verification pending |
| AC-10 | Agile coordination records | PR #290 merged; PR #293 independently approved, integration pending |
| AC-11 | Jury preparation and presentation status | Runbook v0.10 independently approved; targeted recording verification 4/4 PASS; actual jury not performed |
| AC-12 | Applicable running system links | Local startup documented; exact Final runtime verification pending |
| AC-13 | Final consistency audit | Pre-release audit approved and merged through PR #349; post-tag reconciliation pending |
| AC-14 | Submission files and evidence integrity | Final SHA, archive and checksum verification pending |
| AC-15 | Product Owner package authorization | S4-07 (#289) pending |
| AC-16 | Microsoft Teams submission | Not performed; actual confirmation pending |

These assessments distinguish completed preparation
from outstanding Final release and submission verification.

### 14.2 Updated QA and Coordination Evidence

| Record | PR | Revision | Status |
| --- | --- | --- | --- |
| RC quality gate | #344 | ecf11df | QA HOLD |
| Product Owner acceptance v0.4 | #358 | d075d9d | Updated Q02 evidence; independent acceptance pending |
| Meeting and retrospective | #290 | d3105e0 | Independently approved and merged |
| Progress and review SLA | #293 | 8968839 | Independent approval recorded; updated branch verification and integration pending |
| Jury runbook v0.10 | #327 | b9511c2 | Independently approved at 70f87b1; updated branch verification and integration pending |
| Final consistency audit | #349 | 17309f3 | Pre-release audit approved and merged; post-tag reconciliation pending |

The Product Owner acceptance record v0.4 at d075d9d
adds Chrome keyboard-only critical journey evidence,
insufficient-stock rejection and stale-state recovery.

Conditional sign-out verification was previously resolved.
Mandatory stable Firefox and remaining applicable
F-01/Q02 keyboard-only verification remain outstanding.

An order-line quantity-limit discrepancy remains open:
the frontend can permit quantities above the API limit
of 50 when sufficient stock is available. The backend
rejects the request without reserving inventory.

The QA recommendation for a non-blocking disposition
remains conditional on documenting the impact,
workaround, responsible owner and acceptance rationale.
No final disposition or formal acceptance is inferred.

QA HOLD remains applicable. The designated RC automation
results do not establish Final release acceptance.

The December 25 rehearsal remains recorded as completed.
Detailed actual team rehearsal stock measurements
remain pending supporting evidence.

The separate December 26 dedicated demo recording
was produced at revision fc4cb47. Burcu independently
approved runbook v0.10 at 70f87b1, including 4/4
targeted recording verification checks.

This approval does not establish exact Final-tag
verification, QA clearance or Product Owner authorization.
The actual jury presentation has not yet occurred.

### 14.3 Final Release and Submission Controls

| Control | Status |
| --- | --- |
| Final release tag and full SHA | Pending |
| Exact Final CI and test artifacts | Pending |
| Exact Final SonarQube evidence | Pending |
| Source and evidence archive SHA-256 verification | Pending |
| Independent consistency audit approval | Pre-release approval recorded; Final post-tag reconciliation pending |
| S4-07 package authorization | Pending |
| Actual Microsoft Teams receipt | Not yet available |

S4-07 authorization must be obtained before submission.
S4-14 records actual submission confirmation only after
the authorized package has been submitted.

Current decision: NOT READY FOR SUBMISSION.

Supporting evidence:

- https://github.com/seng321-7th-team/PantryChef/pull/350
- https://github.com/seng321-7th-team/PantryChef/commit/ecf11df
- https://github.com/seng321-7th-team/PantryChef/commit/8fd5f51
- https://github.com/seng321-7th-team/PantryChef/commit/4b090ee
- https://github.com/seng321-7th-team/PantryChef/commit/7b07c4f
- https://github.com/seng321-7th-team/PantryChef/commit/3b25f49
- https://github.com/seng321-7th-team/PantryChef/commit/8b9a788
- https://github.com/seng321-7th-team/PantryChef/issues/289

Additional December 26 review evidence:

- https://github.com/seng321-7th-team/PantryChef/pull/350#pullrequestreview-6514837217
- https://github.com/seng321-7th-team/PantryChef/commit/d075d9d
- https://github.com/seng321-7th-team/PantryChef/pull/358#pullrequestreview-6514886949
- https://github.com/seng321-7th-team/PantryChef/pull/327#pullrequestreview-6514832854
- https://github.com/seng321-7th-team/PantryChef/issues/262#issuecomment-8093008791
- https://github.com/seng321-7th-team/PantryChef/commit/d3105e0
- https://github.com/seng321-7th-team/PantryChef/commit/17309f3
