# PantryChef – Architecture Diagrams

Architecture deliverables of the Lead Software Architect (Ayşe Dural): the diagrams made in Sprint 2
and the architecture documents kept up to date in Sprint 3 (S3-19, #148) and for the Final release
(S4-19, #291). Each diagram is kept as an
editable draw.io file; every page is also exported as PNG so it can be viewed on GitHub and included
in the submission ZIP without draw.io.

| Task | Diagram | Source | PNG |
|---|---|---|---|
| S2-12 | C4 System Context | [`c4/PantryChef_C4.drawio`](c4/PantryChef_C4.drawio), page 1 | [Context](c4/PantryChef_C4-1-context.png) |
| S2-13 | C4 Container | [`c4/PantryChef_C4.drawio`](c4/PantryChef_C4.drawio), page 2 | [Container](c4/PantryChef_C4-2-container.png) |
| S2-34 | C4 Component | [`c4/PantryChef_C4.drawio`](c4/PantryChef_C4.drawio), page 3 | [Component](c4/PantryChef_C4-3-component.png) |
| S2-14 | UML Use Case | [`uml/PantryChef_UML_SEQUENCE_STATE_CLASS.drawio`](uml/PantryChef_UML_SEQUENCE_STATE_CLASS.drawio), page 1 | [Use Case](uml/PantryChef_UML-1-use-case.png) |
| S2-14 | UML Sequence (order creation and start of preparation) | same file, page 2 | [Sequence](uml/PantryChef_UML-2-sequence.png) |
| S2-35 | UML State (order lifecycle) | same file, page 3 | [State](uml/PantryChef_UML-3-state.png) |
| S2-14 | UML Class (domain model) | same file, page 4 | [Class](uml/PantryChef_UML-4-class.png) |
| S4-19 | UML Sequence (per-request account check) | same file, page 5 | `uml/PantryChef_UML-5-sequence-account-check.png` (not exported yet) |
| S4-19 | UML Sequence (staff update and lock order) | same file, page 6 | `uml/PantryChef_UML-6-sequence-staff-update.png` (not exported yet) |
| S4-19 | UML Sequence (HTTP request pipeline) | same file, page 7 | `uml/PantryChef_UML-7-sequence-request-pipeline.png` (not exported yet) |
| S2-15 | ER – core tables | [`database/PantryChef_ER.drawio`](database/PantryChef_ER.drawio), page 1 | [Core ER](database/PantryChef_ER-1-core-database-er.png) |
| S2-15 | ER – identity, history and reliability tables | same file, page 2 | [Support ER](database/PantryChef_ER-2-support-er.png) |
| S2-15 | Database constraints and transaction rules | same file, page 3 | [Constraints](database/PantryChef_ER-3-constraints-and-rules.png) |
| S2-23, S4-19 | Deployment view (Docker Compose) | [`deployment-view.drawio`](deployment-view.drawio) | [Deployment](deployment-view.png) |

The diagrams follow API contract v0.5.0 and the Final code on `develop` (S4-19, #291). Pages changed in
S4-19 are exported again as PNG with the same file names; until then a PNG can show the earlier
version of its page.

## Related documents

| Task | Document | Status |
|---|---|---|
| S2-15, S3-15 | [`database-schema.md`](database-schema.md) – tables, DDL, migrations and transaction outlines | Merged (PR #66); migrations in PR #157 and PR #180; Final migrations in PR #306 and PR #313 |
| S2-16, S3-19, S4-19 | [`architecture-decisions.md`](architecture-decisions.md) – ADR-001 to ADR-014 | Merged (PR #64); ADR-012 in PR #149, ADR-013 in PR #217 (S3-19, #148); ADR-014 in S4-19 (#291) |
| S2-17, S3-14 | [`consistency-review.md`](consistency-review.md) – Architecture–SRS–OpenAPI review | Merged (PR #68); Sprint 3 review (section 8) in PR #158 |
| S2-23 | [`infrastructure-requirements.md`](infrastructure-requirements.md) and the [deployment view](deployment-view.png) (Emre Boz) | Merged (PR #36); deployment view updated to the Compose setup in S4-19 (#291) |
| S4-17 | [`idempotency-cleanup-module.md`](idempotency-cleanup-module.md) – decision record for `IdempotencyCleanupModule` | Merged (PR #311) |
| S4-20 | [`backend-debt-register.md`](backend-debt-register.md) – SonarQube findings of the backend and their decisions | Merged (PR #320) |

All related documents are merged into `develop`; the S4-19 changes are listed in the S4-19 pull requests (#291).

## Editing and exporting

- Open a `.drawio` file in [diagrams.net](https://app.diagrams.net) or the draw.io desktop app.
- The C4 and most UML pages were generated from Mermaid; *Arrange → Edit Diagram* on the group shows the
  Mermaid source. Change the source and the shapes together so they stay in sync.
- After a change, export each changed page again as PNG (*File → Export as → PNG*, 150 % zoom, white
  background) with the same file name, so the links in this README stay valid.
