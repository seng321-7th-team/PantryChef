# PantryChef – Git Workflow

**Course:** BM 321 – Software Engineering
**Team:** 7
**Document Owner:** Bilgesu Nacak (Scrum Master)
**Prepared with:** Emre Boz (DevOps), who also owns branch protection and CI
**Status:** In use since Sprint 1, updated for the Final release

This is how we use branches, issues and pull requests in this repo. Most of the rules below are enforced with GitHub rulesets, so GitHub blocks anything that doesn't follow them.

## 1. Branches

We use a simplified Git-Flow. `main` and `develop` are the only permanent branches.

| Branch | From | Merges into | Used for |
|---|---|---|---|
| `main` | - | - | Submitted versions only. Every sprint submission gets a tag. |
| `develop` | `main` | `main` | Default branch. All finished work goes here first. |
| `feature/<issue>-<name>` | `develop` | `develop` | One issue (story, document, bug or task). |
| `release/<version>` | `develop` | `main` | Optional, only if we need last fixes before a submission. |
| `hotfix/<issue>-<name>` | `main` | `main` and `develop` | Optional, urgent fix on a submitted version. |

Branch names are lowercase with hyphens and start with the issue number, e.g. `feature/12-order-create` or `feature/8-openapi-draft`.

## 2. How to work on something

1. Make sure there is an issue for it (or open one with a template) and assign yourself.
2. Create your branch from the latest `develop`:
   ```bash
   git checkout develop
   git pull
   git checkout -b feature/12-order-create
   ```
3. Commit and push:
   ```bash
   git add docs/system-vision.md
   git commit -m "Add order state diagram (#12)"
   git push -u origin feature/12-order-create
   ```
4. Open a pull request into `develop`, write `Closes #12` in the description and add a reviewer.
5. Fix review comments on the same branch. When the PR is approved and the check is green it can be merged. The branch is deleted automatically after the merge.

If `develop` changed in the meantime, click **Update branch** on the PR (or merge `develop` into your branch locally).

Commit messages are short and imperative, with the issue number at the end, e.g. `Fix 409 response for cancel (#14)`.

## 3. Issues

Every change starts with an issue. There are three templates: **User story**, **Task** and **Bug report**. Put the task or story ID in the title, like `[S1-08] Prepare initial OpenAPI YAML` or `[US-03] Waiter creates an order`, and add it to the sprint milestone.

Labels:
- `sprint-1`: planned for Sprint 1
- `user-story`, `task`, `bug`: type of work
- `documentation`, `api`, `testing`, `devops`: area
- `priority: high`, `priority: medium`, `priority: low`

## 4. Pull requests and reviews

- PRs go into `develop`. Only release and hotfix PRs go into `main`.
- Link the issue (`Closes #...`) and add some evidence: validation output, test results or screenshots.
- At least one other team member has to approve. You can't approve your own PR.
- The reviewer checks that the change is correct and clear, and that it still matches the API contract and the order workflow (Pending → Preparing → Ready, or Cancelled).

Merging:
- `feature/*` → `develop`: **Squash and merge**
- `develop` → `main`: **Create a merge commit**, so `main` keeps the history

Rebase merge is turned off.

## 5. Protection rules

Configured in Settings → Rules → Rulesets. Active rulesets: [Protect main branch](https://github.com/seng321-7th-team/PantryChef/rules/26623570), [Protect develop branch](https://github.com/seng321-7th-team/PantryChef/rules/26623572), [Protect release tags](https://github.com/seng321-7th-team/PantryChef/rules/26623573). PR #6 shows them working: it needed an approval and a passing `OpenAPI lint` check before it could merge.

| Rule | `main` | `develop` |
|---|:---:|:---:|
| No direct push, PR required | ✓ | ✓ |
| 1 approval needed | ✓ | ✓ |
| `OpenAPI lint` check must pass | ✓ | ✓ |
| `Frontend build and test` check must pass (since Sprint 3) | ✓ | ✓ |
| `Backend build and test` check must pass (since Sprint 3) | ✓ | ✓ |
| Branch must be up to date with `develop` before merging (since Final, S4-32) | | ✓ |
| No force push, branch can't be deleted | ✓ | ✓ |
| Merge commit only | ✓ | |

**Up to date before merging.** Two PRs can each pass CI alone and still break `develop` together, as #174 and #175 did in Sprint 3. So a PR whose branch is behind `develop` can't be merged: press "Update branch" on the PR (or merge `develop` into the branch), wait until the required checks are green again, then merge.

`sprint-*`, `final-*` and `v*` tags can't be deleted or moved. Nobody is on the bypass list, admins included. Everyone uses their own GitHub account.

## 6. CI

`.github/workflows/ci.yml` runs on every PR and push to `main` and `develop`. The **OpenAPI lint** job checks `api/openapi.yaml` with Redocly CLI, using the `minimal` rules from `redocly.yaml`. Real errors like invalid fields or broken `$ref`s fail the check, style issues only show up as warnings. If `api/openapi.yaml` doesn't exist yet, the job is skipped.

The **Frontend build and test** job runs `npm ci`, `npm run lint`, the Vitest unit tests and `npm run build` in `frontend/`. It is a required check.

The **Backend build and test** job runs `npm ci`, `npm run lint`, `npm run build` and the Jest tests in `backend/`, with a PostgreSQL 18 service container for the integration tests (`TEST_DATABASE_URL`). Then it starts the built API and waits for `GET /v1/health`, so the migrations are checked on a real database too. It is also a required check.

`Docs link check`, `Docker Compose check`, `E2E tests (chromium)`, `E2E tests (firefox)` and `SonarQube analysis` run on every PR too, but they are not required. The full list with the reports each job keeps is in [`docs/devops/sprint3-readiness.md`](devops/sprint3-readiness.md) §3. Every action in `ci.yml` is pinned to a full commit SHA with its version in a comment; change both together when updating an action.

To run the OpenAPI lint locally (needs Node.js):

```bash
npx @redocly/cli@2.64.1 lint api/openapi.yaml
```

## 7. End of sprint

1. All sprint PRs are merged into `develop`.
2. Open a PR from `develop` to `main` ("Sprint 1 release"), get an approval and merge it with a merge commit.
3. Tag the result and push the tag:
   ```bash
   git checkout main
   git pull
   git tag -a sprint-1 -m "Sprint 1 submission"
   git push origin sprint-1
   ```
4. Create a GitHub Release from the tag with links to the deliverables, issues and PRs.

The Final is released the same way with the tag `final-v1.0.0`. The tag is created only after CI and SonarQube have passed on the merge commit in `main`, because a release tag can't be moved or deleted later. The source ZIP and the reports are attached to the GitHub Release.

## 8. Hotfix

Create `hotfix/<issue>-<name>` from `main` and open a PR into `main`. After it's merged, open a second PR from `main` into `develop` so the fix doesn't get lost.
