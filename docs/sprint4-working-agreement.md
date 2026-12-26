# PantryChef — Final Sprint Working Agreement

**Course:** BM321 — Software Engineering
**Team:** Team 7 (6 members)
**Sprint:** Sprint 4 — Final Project Delivery
**Version:** 1.0 — Draft
**Document owner:** Bilgesu Nacak
**Independent reviewer:** Burcu Ücük
**Related issue:** [S4-08 — #255](https://github.com/seng321-7th-team/PantryChef/issues/255)
**Official deadline:** 27 December 2026, 23:59 Türkiye time
**Internal submission target:** 26 December 2026, 20:00 Türkiye time

## 1. Purpose

This working agreement defines the proposed operational,
communication, review, integration and release rules
for the Final Sprint.

It addresses the coordination and integration challenges
documented during the Sprint 3 Review and Retrospective.

The agreement remains subject to documented team
confirmation. It does not claim that all members have
already accepted the proposed working conditions.

## 2. References

- [Final Sprint RACI](sprint4-raci.md)
- [Final Task Register](sprint4-task-register.md)
- [Final Dependency Matrix](sprint4-dependency-matrix.md)
- [Sprint 3 meeting records](sprint3-meeting-notes.md)
- [Sprint 3 RACI](sprint3-raci.md)
- [Sprint 3 consistency review](sprint3-deliverables-consistency-review.md)
- [Final Project Board](https://github.com/orgs/seng321-7th-team/projects/4/views/4)
- [S4-09 — Meeting and Decision Evidence](https://github.com/seng321-7th-team/PantryChef/issues/263)
- [S4-10 — Progress, Blockers and Review SLA](https://github.com/seng321-7th-team/PantryChef/issues/264)

## 3. Task Registration and Ownership

Each primary task must have:

- One unique S4 task identifier.
- One GitHub issue.
- One accountable owner.
- One independent planned reviewer.
- Explicit scope and deliverables.
- Measurable acceptance criteria.
- Dependency and coordination references.
- Relative workload estimate.
- Candidate and review completion dates.
- Final milestone and project board membership.
- Traceable implementation and verification evidence.

Each owner is responsible for registering and maintaining
their own assigned tasks.

The planning baseline contains 42 primary tasks, 42 planned
reviews and 126 relative workload points.

Each member is allocated seven tasks, seven reviews and
21 points, subject to documented capacity confirmation.

Planning points are not working hours or academic grades.

## 4. Project Board Management

The Final project view is filtered by the Final milestone.

The available workflow statuses are:

- Todo: registered but not yet actively executed.
- In Progress: preparation, implementation or review ongoing.
- Done: acceptance criteria, evidence and approval completed.

When a separate In Review status is unavailable,
review-stage tasks remain In Progress with explicit
review information.

Planned reviewer fields do not replace actual GitHub
pull request review requests.

Issue and pull request cards must not be counted as
duplicate primary tasks.

The Scrum Master reconciles the task board and related
issues daily.

## 5. Review Service-Level Agreement

| Activity | Target |
| --- | --- |
| Reviewer assignment | At PR creation |
| Initial reviewer response | Within 12 hours |
| Review decision or justified escalation | Within 24 hours |
| Blocker notification | Within 2 hours of identification |
| Decision documentation | Same day |
| Daily written stand-up | 20:00 Türkiye time |

An initial response acknowledges the request and identifies
review availability or an immediate impediment.

A review decision may be approval, requested changes,
or a documented reason requiring escalation.

Silence is not approval.

These targets are coordination commitments, not mandatory
overnight availability requirements.

Urgent same-day reviews require explicit coordination
between the owner and reviewer.

## 6. Escalation Procedure

1. The owner identifies and documents the blocker.
2. The relevant reviewer or dependency owner is notified.
3. The Scrum Master records the affected tasks and risk.
4. A missed review target requires a documented explanation.
5. At 24 hours of task delay, the owner updates the plan.
6. The Scrum Master coordinates capacity, reassignment
   or prioritization with the Product Owner and Technical Lead.
7. Reviewer reassignment is documented and remains independent.
8. The revised decision and next checkpoint are recorded.

Critical delivery risks require immediate coordination.

If necessary, lower-risk SHOULD items may be deferred
through an explicit Product Owner decision.

Mandatory Final deliverables must not be removed.

## 7. Branch and Pull Request Rules

- Use task-specific feature branches.
- Do not push directly to main or develop.
- Do not rewrite protected branch history.
- Preserve historical sprint tags and releases.
- Prefer small, independently reviewable pull requests.
- Target a maximum of two stacked PR dependency levels.
- Explicitly document unavoidable stacked PR relationships.
- Request the assigned independent reviewer.
- Include relevant unit tests for implementation changes.
- Update OpenAPI before dependent API implementation changes.
- Verify the current develop integration baseline before merge.
- Require successful applicable CI checks.
- Resolve blocking review findings before merge.
- Re-run affected checks when the tested revision changes.

Self-review does not satisfy independent approval.

The PR dependency-level target is distinct from the
longer task-level dependency chains in the sprint plan.

## 8. Shared File Coordination

Changes to shared documentation, README files, API contracts,
CI workflows and configuration must be coordinated with
the relevant document or technical owner.

| Shared area | Coordination owner |
| --- | --- |
| Requirements and backlog | Burcu |
| Sprint coordination documents | Bilgesu |
| OpenAPI and architecture | Ayse |
| QA plans and test evidence | Beyzanur |
| README setup, Docker, CI and release | Emre |
| Frontend and integration documentation | Tugce |

Contributors should announce overlapping work before
modifying shared files.

Conflicts must be resolved without removing valid
changes from another contributor.

Large binary reports should be handled through
appropriate release assets or approved LFS usage.

Secrets and credentials must not be committed.

## 9. Dependency and Handoff Management

The dependency matrix contains:

- 42 primary tasks.
- 131 prerequisite edges.
- 18 coordination references.
- Zero missing dependency IDs.
- Zero self-dependencies.
- Zero detected prerequisite cycles.

The initial schedule analysis identifies:

- 10 predecessor reviews after successor candidate dates.
- 35 same-day review-to-candidate handoffs.
- 10 closure-order risks.

These categories may overlap.

Structural dependency validation does not establish
calendar feasibility.

Dependent preparation may proceed in parallel when
interfaces and assumptions are documented.

Dependent integration and acceptance require verified
prerequisite outputs.

### 9.1 Proposed Risk Treatment

| Dependency | Proposed treatment |
| --- | --- |
| S4-39 to S4-04 | Incremental UI evidence handoff and final integrated acceptance |
| S4-18 to S4-23 | Early test preparation and final backend regression verification |
| S4-33 to S4-26 | Early RC Sonar evidence for QA review |
| S4-26 to S4-05 | Independent QA evidence before Product Owner acceptance |
| S4-34 to S4-27 | Coordinated final SHA test and release evidence |
| S4-27 and S4-34 to S4-13 | Final technical evidence by 26 December, 12:00 |
| S4-13, S4-27 and S4-34 to S4-07 | Reconciled evidence and audit before submission authorization |

The proposed handoffs require owner and reviewer
confirmation during sprint planning.

No task deadline is silently changed by this document.

Same-day handoffs require an agreed evidence delivery
time and independent review sequence.

## 10. Communication and Meeting Evidence

The Scrum Master coordinates:

- Sprint Planning and capacity confirmation.
- Daily written stand-up records.
- Decision and impediment documentation.
- Intermediate real-stack review.
- Feature freeze coordination.
- Final Sprint Review and Retrospective.
- Jury rehearsal coordination.
- Final submission readiness tracking.

Daily stand-up inputs contain:

- Completed work and supporting links.
- Planned next work.
- Current blockers or explicit absence of blockers.
- Dependencies requiring coordination.

Individual feedback must be attributed to its source.

Missing responses are recorded as pending or unavailable.
Feedback and meeting attendance must not be fabricated.

## 11. Final Sprint Checkpoints

All times are Türkiye time.

| Date | Planned checkpoint |
| --- | --- |
| 15 December, 18:00 | Initial issue registration target |
| 15 December, 20:00 | Kickoff and capacity confirmation |
| 16 December | Scope freeze |
| 16-17 December | API, requirements and QA baseline |
| 18-19 December | Docker and reproducible fixture handoffs |
| 20 December, 20:00 | Intermediate actual-stack smoke review |
| 21-22 December | Integration, E2E and technical verification |
| 23 December, 20:00 | Feature freeze |
| 24 December | Release candidate verification |
| 25 December | Product acceptance, Review, Retrospective and rehearsal |
| 26 December, 12:00 | S4-34 and S4-27 technical evidence |
| 26 December, 15:00 | S4-13 final consistency audit |
| 26 December, 18:00 | S4-07 Product Owner authorization |
| 26 December, 20:00 | S4-14 internal Teams submission target |
| 27 December, 23:59 | Official submission deadline |

Individual retrospective inputs are requested by
25 December, 16:00 Türkiye time.

The official jury date remains subject to the instructor's
announcement.

The final day is a delivery buffer, not a new
feature development period.

## 12. Scope and Quality Controls

The Final scope is determined by the Product Owner
with technical and QA consultation.

Staff administration remains conditional on the
approved Final scope and API contract.

Purchasing, goods receipt and table reservations
are not automatically introduced.

After feature freeze, changes are restricted to
authorized release-blocking corrections.

Release readiness requires:

- Verified critical product flows.
- Correct authorization and stock invariants.
- One-command Docker startup.
- Successful applicable unit, integration and E2E tests.
- At least 50 percent standalone unit-test coverage.
- Executed SonarQube analysis and technical debt reporting.
- Documented quality gate and remaining findings.
- Traceability to the tested release revision.
- Independent QA and Product Owner acceptance.

A failed mandatory verification must not be reported
as PASS.

Unresolved release blockers prevent authorization.

## 13. Evidence Standard

Each applicable verification record identifies:

- Task and requirement identifiers.
- Commit SHA or release tag.
- Environment and execution command.
- Verification scope.
- Expected and actual results.
- Test or analysis outcome.
- Relevant PR, CI, report or comment permalink.
- Reviewer decision and remaining limitations.

Historical Sprint 3 evidence remains unchanged.

Post-release documentation changes are distinguished
from the tested release revision.

## 14. Retrospective Action Traceability

The following mappings connect Sprint 3 improvement
proposals to planned Final Sprint work.

| Action | Improvement area | Final tasks |
| --- | --- | --- |
| RET-01 | Dependency matrix | S4-08, S4-10 |
| RET-02 | Review response targets | S4-08, S4-10 |
| RET-03 | Smaller PRs | S4-10, S4-32 |
| RET-04 | Current develop verification | S4-10, S4-32 |
| RET-05 | Intermediate real-stack verification | S4-09, S4-29, S4-39 |
| RET-06 | Standalone unit coverage | S4-22, S4-27, S4-32 |
| RET-07 | Feature and evidence alignment | S4-04, S4-13, S4-41 |
| RET-08 | Docker and environment readiness | S4-29, S4-35 |
| RET-09 | Scope and decision register | S4-01, S4-09 |
| RET-10 | Formal performance verification | S4-25 |
| RET-11 | Negative authorization and E2E tests | S4-23, S4-24 |
| RET-12 | Release checklist and evidence | S4-13, S4-14, S4-34 |
| RET-13 | Deferred findings | S4-01, S4-13 |
| RET-14 | Early retrospective feedback | S4-09 |
| RET-15 | Shared documentation coordination | S4-10 |
| AY-01 | Up-to-date branches | S4-10, S4-32 |
| AY-02 | Review within 24 hours | S4-10 |
| AY-03 | Limited stacked PR depth | S4-08, S4-10 |
| AY-04 | Early API 0.5.0 alignment | S4-15 |
| AY-05 | Large binary asset handling | S4-19, S4-34 |

These mappings are planned implementation actions,
not claims of completed retrospective improvements.

Actual outcomes and supporting evidence are recorded
during the sprint and reviewed at the final retrospective.

## 15. Team Confirmation Register

| Member | Capacity confirmed | Agreement confirmed | Evidence |
| --- | --- | --- | --- |
| Burcu | Pending | Pending | Pending |
| Bilgesu | Pending | Pending | Pending |
| Ayse | Pending | Pending | Pending |
| Beyzanur | Pending | Pending | Pending |
| Emre | Pending | Pending | Pending |
| Tugce | Pending | Pending | Pending |

Confirmation requires a recorded individual response
or an attributable team planning decision.

The register will be updated with actual evidence.

## 16. Approval and Change Control

The Scrum Master maintains this agreement and
coordinates exceptions with relevant owners.

Changes require a documented reason, affected tasks,
responsible decision-makers and revised checkpoints.

Current status:

- Working agreement: Draft.
- Dependency risk treatment: Proposed.
- Individual capacity confirmation: Pending.
- Team agreement confirmation: Pending.
- Independent Product Owner approval: Pending.

Historical Sprint 1-3 records remain unchanged.

## Team Planning Confirmation — 15 December 2026

The Scrum Master reported that all six team members
confirmed the Final Sprint planning arrangements
through the team WhatsApp group.

| Member | Confirmation |
| --- | --- |
| Burcu | Confirmed |
| Bilgesu | Confirmed |
| Ayse | Confirmed |
| Beyzanur | Confirmed |
| Emre | Confirmed |
| Tugce | Confirmed |

Confirmed planning arrangements include:

- Seven tasks and seven independent reviews per member.
- Twenty-one workload points per member.
- Planned candidate and review deadlines.
- Task dependencies and sprint coordination.
- Initial review response within 12 hours.
- Review decision or justified escalation within 24 hours.
- Blocker notification within 2 hours.
- Maximum two levels of dependent pull requests.

Evidence source: Scrum Master's report of team
WhatsApp confirmations on December 15, 2026.

Individual message transcripts and timestamps are
not reproduced in this document.

Formal independent Product Owner approval of
PR #281 remains a separate acceptance requirement.
