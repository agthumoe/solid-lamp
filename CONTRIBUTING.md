# Contributing

Read [AGENTS](AGENTS.md), [STATUS](docs/STATUS.md), [PLAN](docs/PLAN.md) and the [development handbook](docs/development/README.md). Create or select a GitHub task **before writing project files**. Use the task and bug templates to define scope, acceptance, checks and dependencies. Respect owner-controlled phase gates.

## Setup

Node 24, corepack and Docker are required. `pnpm install` also activates the Git hooks; do this in every clone and worktree.

```bash
corepack enable pnpm          # once per Node install; scripts call `pnpm` by name
corepack pnpm install --frozen-lockfile
test -x .husky/_/pre-push   # hooks are active
```

## Workflow

1. Create an issue branch from `main` in its own [worktree](docs/development/worktrees.md).
2. Make small commits that include the issue number. The pre-commit gate checks staged files.
3. Run `pnpm verify`. The pre-push gate runs the same checks on the commit you push.
4. Get a review, then open a PR with the tested commit, the results, and any skipped checks and risks.
5. Update STATUS, PLAN and the issue, following the [handoff procedure](docs/development/handoffs.md).

There is no hosted CI. The [local gates](docs/development/quality-gates.md) are the only automated check, so never bypass them, and report results exactly.

Review standards: [delivery](docs/development/delivery.md), [architecture/API](docs/development/architecture-api.md), [frontend/state](docs/development/frontend-state.md), [database](docs/development/database.md), [AI](docs/development/ai.md) and [operations](docs/development/operations.md).

This repository is public. Do not publish private vault content, secrets, credentials or debug dumps. Vendored skills are pinned references; update them only through a reviewed issue, with licenses and hashes preserved.
