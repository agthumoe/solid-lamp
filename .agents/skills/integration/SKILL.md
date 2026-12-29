---
name: integration
description: Combine finished branches, update a branch from main, or connect a new external component in this repository. Use for merge preparation and for service or adapter integration.
---

# Integration

## Combining branches

1. Check that each branch has its issue, recorded gate result and review.
2. Work on a separate integration branch and worktree. Merge in dependency order.
3. Bring a branch up to date by merging `origin/main` in its own worktree. Do not rewrite shared history.
4. Resolve a conflict by understanding both sides; ask the branch owner when intent is unclear.
5. Run `pnpm verify` on the combined tree. Passing branches do not prove a passing combination.
6. Update canonical STATUS, PLAN and TRACKING once, here.
7. Open the PR. The owner merges.

## Connecting a component

1. Require an accepted ADR and a spec that names its owner, data, identity, approval path and removal plan.
2. Integrate through a published contract, never another component's database or internals.
3. Give each client its own identity and least scope. Send model calls through the inference service.
4. Test timeouts, retries, duplicates, unavailability and refusal against a fake, then against the real component with synthetic data.
5. Pin the version, record the license, and add its ports to `doctor`.
