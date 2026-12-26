# PantryChef — Final Sprint Dependency Matrix

**Course:** BM321 — Software Engineering
**Team:** Team 7
**Sprint:** Sprint 4 — Final Project Delivery
**Version:** 1.0 — Draft
**Document owner:** Bilgesu Nacak
**Independent reviewer:** Burcu Ücük
**Related issue:** [S4-08 — #255](https://github.com/seng321-7th-team/PantryChef/issues/255)
**Official deadline:** 27 December 2026, 23:59 Türkiye time

## 1. Purpose

Define prerequisite relationships, coordination interfaces,
integration sequencing and scheduling risks for all 42
Final Sprint tasks.

The source is Final Task Allocation v1.0. No approved
task assignment or deadline is silently changed.

## 2. References

- [Final Task Register](sprint4-task-register.md)
- [Final RACI Matrix](sprint4-raci.md)
- [Sprint 3 meeting and retrospective records](sprint3-meeting-notes.md)
- [Final Project Board](https://github.com/orgs/seng321-7th-team/projects/4/views/4)

## 3. Dependency Classification

- Prerequisite: required output before dependent integration or acceptance.
- Coordination: shared interface or evidence requiring parallel communication.
- Continuous task: ongoing work rather than a single end-date activity.

Preparation may proceed in parallel using agreed contracts,
fixtures and draft evidence. Dependent acceptance cannot
be completed before its required inputs are verified.

Coordination links are not blocking graph edges.

## 4. Master Dependency Matrix

| Task | Owner | Prerequisites | Coordination | Candidate | Review due |
| --- | --- | --- | --- | --- | --- |
| S4-01 | burcucuk5 | None | None | 2026-12-15 | 2026-12-16 |
| S4-02 | burcucuk5 | S4-01 | None | 2026-12-16 | 2026-12-17 |
| S4-03 | burcucuk5 | S4-01, S4-15 | S4-16, S4-38 | 2026-12-19 | 2026-12-20 |
| S4-04 | burcucuk5 | S4-02, S4-36, S4-37, S4-38, S4-39 | None | 2026-12-21 | 2026-12-22 |
| S4-05 | burcucuk5 | S4-04, S4-25, S4-26, S4-32, S4-41 | None | 2026-12-24 | 2026-12-25 |
| S4-06 | burcucuk5 | S4-02, S4-11 | S4-12 | 2026-12-22 | 2026-12-23 |
| S4-07 | burcucuk5 | S4-05, S4-13, S4-27, S4-33, S4-34 | None | 2026-12-25 | 2026-12-26 |
| S4-08 | BilgesuNacak | None | None | 2026-12-15 | 2026-12-16 |
| S4-09 | BilgesuNacak | S4-08 | None | 2026-12-25 | 2026-12-26 |
| S4-10 | BilgesuNacak | S4-08 | None | 2026-12-25 | 2026-12-26 |
| S4-11 | BilgesuNacak | S4-01, S4-15 | S4-29 | 2026-12-18 | 2026-12-19 |
| S4-12 | BilgesuNacak | S4-06, S4-11, S4-21, S4-41 | S4-28, S4-35, S4-42 | 2026-12-25 | 2026-12-26 |
| S4-13 | BilgesuNacak | S4-05, S4-27, S4-33, S4-34, S4-41 | None | 2026-12-25 | 2026-12-26 |
| S4-14 | BilgesuNacak | S4-07, S4-13, S4-34 | None | 2026-12-26 | 2026-12-27 |
| S4-15 | ayseddurall | S4-01 | None | 2026-12-16 | 2026-12-17 |
| S4-16 | ayseddurall | S4-01, S4-15 | None | 2026-12-19 | 2026-12-20 |
| S4-17 | ayseddurall | S4-15 | None | 2026-12-20 | 2026-12-21 |
| S4-18 | ayseddurall | S4-15, S4-16, S4-31 | None | 2026-12-21 | 2026-12-22 |
| S4-19 | ayseddurall | S4-15, S4-16, S4-17, S4-18, S4-20, S4-29, S4-31, S4-36, S4-37, S4-38, S4-39, S4-40 | None | 2026-12-23 | 2026-12-24 |
| S4-20 | ayseddurall | S4-30, S4-17, S4-18 | None | 2026-12-22 | 2026-12-23 |
| S4-21 | ayseddurall | S4-19, S4-20, S4-30 | None | 2026-12-24 | 2026-12-25 |
| S4-22 | beyzanuralpayy | S4-01 | S4-02 | 2026-12-16 | 2026-12-17 |
| S4-23 | beyzanuralpayy | S4-15, S4-11, S4-22, S4-16, S4-17, S4-18, S4-31 | None | 2026-12-21 | 2026-12-22 |
| S4-24 | beyzanuralpayy | S4-11, S4-22, S4-29, S4-36, S4-37, S4-38 | S4-39 | 2026-12-21 | 2026-12-22 |
| S4-25 | beyzanuralpayy | S4-01, S4-11, S4-29, S4-17 | None | 2026-12-22 | 2026-12-23 |
| S4-26 | beyzanuralpayy | S4-23, S4-24, S4-25, S4-30, S4-32, S4-33, S4-41 | None | 2026-12-24 | 2026-12-25 |
| S4-27 | beyzanuralpayy | S4-26, S4-33, S4-34 | None | 2026-12-25 | 2026-12-26 |
| S4-28 | beyzanuralpayy | S4-25, S4-26 | S4-27 | 2026-12-25 | 2026-12-26 |
| S4-29 | emrboz | S4-01 | S4-11 | 2026-12-18 | 2026-12-19 |
| S4-30 | emrboz | None | S4-22 | 2026-12-17 | 2026-12-18 |
| S4-31 | emrboz | S4-15 | None | 2026-12-19 | 2026-12-20 |
| S4-32 | emrboz | S4-22, S4-29, S4-30 | S4-23, S4-24 | 2026-12-20 | 2026-12-21 |
| S4-33 | emrboz | S4-20, S4-30, S4-32, S4-40 | None | 2026-12-24 | 2026-12-25 |
| S4-34 | emrboz | S4-05, S4-26, S4-33, S4-41 | None | 2026-12-25 | 2026-12-26 |
| S4-35 | emrboz | S4-29, S4-32 | S4-41 | 2026-12-23 | 2026-12-24 |
| S4-36 | tucevik | S4-01, S4-15 | None | 2026-12-19 | 2026-12-20 |
| S4-37 | tucevik | S4-15, S4-31 | None | 2026-12-20 | 2026-12-21 |
| S4-38 | tucevik | S4-01, S4-03, S4-16 | None | 2026-12-20 | 2026-12-21 |
| S4-39 | tucevik | S4-11, S4-29, S4-36, S4-37, S4-38 | S4-24 | 2026-12-21 | 2026-12-22 |
| S4-40 | tucevik | S4-30, S4-36, S4-37, S4-38, S4-39 | None | 2026-12-22 | 2026-12-23 |
| S4-41 | tucevik | S4-36, S4-37, S4-38, S4-39, S4-40, S4-29, S4-24 | None | 2026-12-23 | 2026-12-24 |
| S4-42 | tucevik | S4-41 | S4-12, S4-34 | 2026-12-25 | 2026-12-26 |

S4-09 and S4-10 are continuous activities.
Their final closure dates do not postpone daily work.

## 5. Dependency Graph Verification

- Primary tasks: 42.
- Prerequisite edges: 131.
- Coordination references: 18.
- Missing prerequisite IDs: 0.
- Self-dependencies: 0.
- Dependency cycles: 0.
- Graph structure: PASS.

A valid topological ordering is:

S4-01 → S4-02 → S4-15 → S4-03 → S4-36 → S4-31 → S4-37 → S4-16 → S4-38 → S4-11 → S4-29 → S4-39 → S4-04 → S4-17 → S4-25 → S4-22 → S4-18 → S4-23 → S4-24 → S4-30 → S4-32 → S4-20 → S4-40 → S4-33 → S4-41 → S4-26 → S4-05 → S4-06 → S4-34 → S4-27 → S4-13 → S4-07 → S4-08 → S4-09 → S4-10 → S4-19 → S4-21 → S4-12 → S4-14 → S4-28 → S4-35 → S4-42

This ordering is not a sequential execution schedule.
Independent tasks may be executed in parallel.

## 6. Submission Dependency Chain

Longest prerequisite chain leading to Teams submission:

S4-01 → S4-15 → S4-31 → S4-37 → S4-39 → S4-40 → S4-33 → S4-26 → S4-05 → S4-34 → S4-27 → S4-13 → S4-07 → S4-14

Chain length: 14 tasks.

Longest chain anywhere in the planned graph:

S4-01 → S4-15 → S4-31 → S4-37 → S4-39 → S4-40 → S4-33 → S4-26 → S4-05 → S4-34 → S4-27 → S4-13 → S4-07 → S4-14

These chains are structural indicators of dependency risk.
They are not duration-based Critical Path Method results.
Planning points are relative estimates rather than durations.
A formal CPM duration calculation requires confirmed task
durations, resource availability and working calendars.

## 7. Schedule Pressure Analysis

Predecessor review dates are compared with successor
candidate dates as a conservative handoff check.
A flagged edge does not automatically prove a missed deadline.

- Review after successor candidate date: 10.
- Same-day review and candidate handoffs: 35.
- Predecessor review on or after successor review: 10.

### 7.1 Review After Candidate Date

| Predecessor | Successor | Predecessor review | Successor candidate |
| --- | --- | --- | --- |
| S4-39 | S4-04 | 2026-12-22 | 2026-12-21 |
| S4-26 | S4-05 | 2026-12-25 | 2026-12-24 |
| S4-13 | S4-07 | 2026-12-26 | 2026-12-25 |
| S4-27 | S4-07 | 2026-12-26 | 2026-12-25 |
| S4-34 | S4-07 | 2026-12-26 | 2026-12-25 |
| S4-27 | S4-13 | 2026-12-26 | 2026-12-25 |
| S4-34 | S4-13 | 2026-12-26 | 2026-12-25 |
| S4-18 | S4-23 | 2026-12-22 | 2026-12-21 |
| S4-33 | S4-26 | 2026-12-25 | 2026-12-24 |
| S4-34 | S4-27 | 2026-12-26 | 2026-12-25 |

### 7.2 Same-day Handoffs

| Predecessor | Successor | Shared date |
| --- | --- | --- |
| S4-01 | S4-02 | 2026-12-16 |
| S4-37 | S4-04 | 2026-12-21 |
| S4-38 | S4-04 | 2026-12-21 |
| S4-41 | S4-05 | 2026-12-24 |
| S4-05 | S4-07 | 2026-12-25 |
| S4-33 | S4-07 | 2026-12-25 |
| S4-21 | S4-12 | 2026-12-25 |
| S4-05 | S4-13 | 2026-12-25 |
| S4-33 | S4-13 | 2026-12-25 |
| S4-07 | S4-14 | 2026-12-26 |
| S4-13 | S4-14 | 2026-12-26 |
| S4-34 | S4-14 | 2026-12-26 |
| S4-01 | S4-15 | 2026-12-16 |
| S4-20 | S4-19 | 2026-12-23 |
| S4-40 | S4-19 | 2026-12-23 |
| S4-18 | S4-20 | 2026-12-22 |
| S4-19 | S4-21 | 2026-12-24 |
| S4-01 | S4-22 | 2026-12-16 |
| S4-17 | S4-23 | 2026-12-21 |
| S4-37 | S4-24 | 2026-12-21 |
| S4-38 | S4-24 | 2026-12-21 |
| S4-41 | S4-26 | 2026-12-24 |
| S4-26 | S4-27 | 2026-12-25 |
| S4-33 | S4-27 | 2026-12-25 |
| S4-26 | S4-28 | 2026-12-25 |
| S4-05 | S4-34 | 2026-12-25 |
| S4-26 | S4-34 | 2026-12-25 |
| S4-33 | S4-34 | 2026-12-25 |
| S4-31 | S4-37 | 2026-12-20 |
| S4-03 | S4-38 | 2026-12-20 |
| S4-16 | S4-38 | 2026-12-20 |
| S4-37 | S4-39 | 2026-12-21 |
| S4-38 | S4-39 | 2026-12-21 |
| S4-39 | S4-40 | 2026-12-22 |
| S4-40 | S4-41 | 2026-12-23 |

### 7.3 Closure-order Risks

| Predecessor | Successor | Required action |
| --- | --- | --- |
| S4-39 | S4-04 | Agree explicit evidence handoff and review order |
| S4-26 | S4-05 | Agree explicit evidence handoff and review order |
| S4-13 | S4-07 | Agree explicit evidence handoff and review order |
| S4-27 | S4-07 | Agree explicit evidence handoff and review order |
| S4-34 | S4-07 | Agree explicit evidence handoff and review order |
| S4-27 | S4-13 | Agree explicit evidence handoff and review order |
| S4-34 | S4-13 | Agree explicit evidence handoff and review order |
| S4-18 | S4-23 | Agree explicit evidence handoff and review order |
| S4-33 | S4-26 | Agree explicit evidence handoff and review order |
| S4-34 | S4-27 | Agree explicit evidence handoff and review order |

## 8. Required Integration Handoffs

| Area | Tasks | Handoff condition |
| --- | --- | --- |
| Scope and contract | S4-01, 02, 15, 22 | Scope, API and test criteria confirmed before dependent acceptance |
| Fixtures and Docker | S4-11, 29 | Shared fixture contract; isolated test data and repeatable startup |
| Backend and frontend | S4-03, 16–18, 31, 36–39 | Approved API contract and testable integrated revision |
| Integration and E2E | S4-23, 24, 32, 39 | Real PostgreSQL and HTTP environment with automated evidence |
| Performance | S4-25 | Confirmed workload, isolated inventory and measured results |
| Technical debt | S4-20, 30, 33, 40 | Baseline and final analysis tied to identified revisions |
| Architecture | S4-19, 21 | Diagrams and technical defense reflect implemented behavior |
| Release quality | S4-05, 26, 33, 34, 41 | RC evidence before release; repeat checks for final SHA |
| Final reporting | S4-27, 34 | Release identity and evidence assets reconciled together |
| Jury rehearsal | S4-06, 12, 21, 28, 35, 42 | Six individual contributions and fallback demonstration |
| Submission | S4-07, 13, 14 | QA audit and PO authorization before Teams upload |

## 9. Final Delivery Sequence

| Checkpoint | Target, Türkiye time |
| --- | --- |
| Feature freeze | 23 December, 20:00 |
| RC verification | 24 December |
| Product acceptance and rehearsal | 25 December |
| Final release and technical evidence | 26 December, 12:00 |
| Final consistency audit | 26 December, 15:00 |
| Product Owner authorization | 26 December, 18:00 |
| Internal Teams submission | 26 December, 20:00 |
| Official deadline | 27 December, 23:59 |

The 26 December checkpoints override general review deadlines.
Release and reporting tasks require explicit evidence handoffs.

S4-26 verifies the release candidate before S4-34 release.
S4-27 and S4-34 reconcile exact final SHA evidence.
If the final revision changes, affected checks must be repeated.

S4-13 also reconciles meeting, progress and rehearsal evidence
from S4-09, S4-10 and S4-12 before submission readiness.
These are cross-deliverable audit inputs, not newly imposed
blocking graph edges in this v1.0 dependency baseline.

## 10. Risk Mitigation and Escalation

- Confirm scope, interfaces and acceptance criteria early.
- Prepare dependent work in parallel where safe.
- Prefer small independently reviewable PRs.
- Target no more than two stacked PR dependency levels.
- Confirm explicit handoff times for same-day dependencies.
- Escalate blockers within two hours of identification.
- Track initial reviewer response within twelve hours.
- Obtain review, decision or escalation within twenty-four hours.
- Preserve current-develop verification before merging.
- Record schedule adjustments with owner and reviewer agreement.
- Do not waive mandatory Final deliverables.
- Do not close dependent acceptance against unverified inputs.

## 11. Verification and Approval Status

- Dependency graph structure: PASS.
- Schedule feasibility: requires handoff reconciliation.
- Team capacity confirmation: pending.
- Critical-path duration analysis: pending confirmed durations.
- Independent Product Owner review: pending.

Scheduling risks are explicitly retained for team planning.
This draft does not claim that all calendar conflicts
have been resolved.

Historical Sprint 1–3 records remain unchanged.

## 12. Dependency Clarification — 15 December 2026

### S4-29 — Docker Delivery

**Source:** Written coordination response from Emre
on 15 December 2026, reported by the Scrum Master.

The task owner confirmed the following interpretation:

- S4-01 remains a prerequisite for final task acceptance.
- S4-11 remains a coordination dependency.
- Development, review and merge of PR #278 may proceed
  independently of S4-01 approval, subject to normal
  review, CI and integration requirements.
- Issue #270 must remain open until S4-01 is approved
  and Docker delivery is checked against the approved scope.
- The task owner is responsible for the final scope
  compatibility verification and closure evidence.

The issue description has been updated and verified.
Project Board field re-verification remains pending.

Evidence:

- [S4-29 issue #270](https://github.com/seng321-7th-team/PantryChef/issues/270)
- [Docker delivery PR #278](https://github.com/seng321-7th-team/PantryChef/pull/278)
- [S4-01 scope issue #265](https://github.com/seng321-7th-team/PantryChef/issues/265)
- [S4-11 fixture issue #266](https://github.com/seng321-7th-team/PantryChef/issues/266)

This clarification distinguishes PR integration
from final task acceptance and issue closure.

No prerequisite or coordination edge has changed.

The existing graph structure, schedule pressure
analysis and structural dependency chains remain
unchanged. Other schedule handoff decisions and
independent Product Owner review remain pending.

## Final Dependency Reconciliation — 15 December 2026

| Verification | Result |
| --- | --- |
| Primary task reconciliation | 42/42 PASS |
| Prerequisite references | 131/131 PASS |
| Coordination references | 18/18 PASS |
| Issue-to-matrix discrepancies | 0 |
| Missing dependency identifiers | 0 |
| Prerequisite cycles | 0 |

All registered GitHub issue dependency declarations
were compared against the dependency matrix.

The existing structural dependency chain remains
unchanged. Schedule pressure findings and mitigation
proposals remain documented for ongoing monitoring.

Team planning confirmation was reported by the
Scrum Master and recorded in the working agreement.

Truncated Project Board dependency values were
not independently verified in full.

Formal independent Product Owner approval remains
pending.
