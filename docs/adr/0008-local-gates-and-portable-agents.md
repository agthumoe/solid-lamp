# ADR 0008 — Local quality gates and portable agent configuration

Date: 2026-12-28. Status: **proposed**. Tracking: [#141](https://github.com/agthumoe/solid-lamp/issues/141). Related: [ADR 0003](0003-development-architecture.md).

## Context

The owner asked for hosted CI to be retired in favor of local gates, and for one governance source that serves Claude Code, Codex and Google's CLI. `main` requires a hosted `compliance` check. Agent guidance was written for two named agents and dated rounds of work.

## Decision

1. Husky runs a fast pre-commit gate and a full pre-push gate. The push gate runs every `pnpm check` step plus the integration suite on throwaway containers with the hosted job's image digests. Details: [quality gates](../development/quality-gates.md).
2. Hosted workflows are removed and the `compliance` status check is dropped from branch protection. Pull requests, resolved conversations, administrator enforcement, and the bans on force pushes and deletion stay.
3. `AGENTS.md` stays canonical. Skills live in `.agents/skills` and subagents in `.agents/agents`. Runtime files are generated or linked, and drift fails `pnpm docs:check`.
4. pstack is used through its official Claude Code plugin, pinned to a commit. Other runtimes get a small vendored subset, pinned and hashed.

## Alternatives

- **Keep hosted CI beside the hooks.** Safer, because a merge would still be independently checked. Not chosen: the owner asked for it to be disabled.
- **Post a commit status from the local gate and require it.** It would block accidental merges, but the author can post it without running anything. Can be added later.
- **Write each runtime's files by hand.** They would drift.
- **Vendor all of pstack.** Most of it depends on multi-model orchestration or repeats project skills.

## Consequences

Nothing on GitHub proves that a commit passed. Merges rely on hooks, recorded evidence and discipline. Pushing needs Docker. A contributor without the hooks is not blocked, which matters because the repository is public. The scheduled dependency audit also ends, so it becomes a manual weekly task.

This ADR covers development governance only. The 2.0 runtime architecture needs its own ADR.

## Native delegation (#141, 2026-12-30)

The initiating session owns routing, integration and acceptance. Use a skill for judgment and generated role definitions for access and context. A scheduler and shared message store would duplicate native sessions and GitHub tracking. The trade-off is that a route is guidance. Only adapter consistency and local checks are executable gates.
