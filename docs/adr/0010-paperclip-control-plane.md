# ADR 0010: Paperclip as the organizational control plane

Date: 2026-12-29. Status: **proposed**, not accepted. Tracking: [#144](https://github.com/agthumoe/solid-lamp/issues/144). Spec: [Paperclip control plane](../specs/paperclip-control-plane.md). Related: [ADR 0009](0009-policy-aware-execution-router.md).

## Context

The owner wants Paperclip to be the source of truth for organizational tasks and assignments, with Claude Code, Codex, Gemini and local models as workers, no paid API access, and no second task database or scheduler. Private data must stay on this machine.

## Decision (proposed)

1. Paperclip holds all organizational state. The repository holds definitions and applies them through Paperclip's API.
2. Two companies separate data, because agents can read their whole company. Cloud runtimes exist only where all data is `public` or `approved-code`.
3. Local agents use Paperclip's `process` adapter and a small worker that calls the execution router with local runtimes only.
4. Cloud agents use Paperclip's own adapters and the owner's subscriptions, in a separate clone, confined by Bubblewrap.
5. Paperclip runs in `authenticated` mode on loopback, with the `subscription_only` billing policy.
6. Agents are always imported paused, without timers.

## Alternatives

- **One company:** simpler, but every cloud agent could read personal tasks.
- **Point Paperclip at Ollama directly:** less code, but it bypasses `LlmGate` and the data-class policy.
- **Start cloud agents through `packages/execution`:** one path for everything, but it duplicates Paperclip's sessions, limits and usage records.
- **`local_trusted` mode:** no login, but any local process, agents included, could act as the owner.

## Consequences

- Cloud agents are development tools for approved code, as AGENTS constraint 1 allows. The router's own cloud adapters stay disabled.
- Paperclip changes quickly. The version is pinned, and the live checks in the spec must be repeated on upgrade.
- Paperclip's embedded Postgres uses a default password on loopback, so any local process of this user can read task text.

## Evidence still needed

- One task each on Codex and Gemini, and the engineering workflow with Codex as reviewer.
- The role list in the 2.0 master plan.
