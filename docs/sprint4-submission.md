# PantryChef — Final Submission Package

## 1. Project Information

| Field | Value |
| --- | --- |
| Course | BM321 — Software Engineering |
| Project | PantryChef |
| Team | Team 7 |
| Sprint | Sprint 4 — Final Project Delivery |
| Document version | 0.1 — Preparation draft |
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

No public deployment or successful Final startup is asserted.

## 5. Technical Quality Evidence

Preliminary develop revision:
76b9f802208d3cffdb9228eb0e9c50d49b4da9a9.

CI #961: eight successful jobs.

This is interim evidence, not the Final release identity.

| Evidence | Final verification |
| --- | --- |
| Backend unit-only coverage | Pending exact-SHA reconciliation |
| PostgreSQL integration reports | Pending |
| Chromium and Firefox E2E reports | Pending |
| Formal performance evidence | Pending Final applicability reconciliation |
| SonarQube and technical debt report | Pending |
| RC quality gate | Pending |
| Product Owner acceptance | Pending |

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

## 7. Individual Contribution and Agile Evidence

- [Sprint 4 task register](sprint4-task-register.md)
- [Meeting and decision evidence](https://github.com/seng321-7th-team/PantryChef/pull/290)
- [Progress and impediment records](https://github.com/seng321-7th-team/PantryChef/pull/293)
- [Consistency and contribution audit](https://github.com/seng321-7th-team/PantryChef/pull/349)

The complete individual contribution evidence index
will be finalized under S4-13.

## 8. Jury Demonstration and Defense

- [Jury runbook](https://github.com/seng321-7th-team/PantryChef/pull/327)
- Internal rehearsal: scheduled for December 25.
- Rehearsal results: pending.
- Actual jury presentation: not yet completed.

Individual defense materials and attributable feedback
must be reconciled before submission.

## 9. Final Release and Consistency Audit

| Item | Status |
| --- | --- |
| Final release tag | Pending |
| Exact release commit SHA | Pending |
| Verified source archive | Pending |
| Evidence archives and checksums | Pending |
| S4-13 consistency audit | In progress |
| S4-07 Product Owner authorization | Pending |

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
| Final package | Pending |
| Product Owner authorization | Pending |
| Submitted by | Pending |
| Actual submission date and time | Pending |
| Teams confirmation evidence | Pending |

Current decision: NOT READY FOR SUBMISSION.

This preparation draft does not establish Final acceptance,
release authorization or completed Microsoft Teams submission.
