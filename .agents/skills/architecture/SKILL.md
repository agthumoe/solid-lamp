---
name: architecture
description: Design a change before code in this repository. Use when work crosses a package or process boundary, adds a contract, dependency or data store, or needs a spec or ADR.
---

# Architecture

Sources: [ARCHITECTURE](../../../docs/ARCHITECTURE.md), [structure](../../../docs/development/structure.md), [architecture and API](../../../docs/development/architecture-api.md), [ADRs](../../../docs/adr/). Code wins over a stale document: check, then report the mismatch.

1. State the problem, the acceptance criteria and the non-goals from the issue.
2. Trace the current flow through real files. Name the owner of each piece of state.
3. Compare alternatives only for genuine uncertainty. Describe types, ports, module boundaries, failure behavior. Prefer the one where callers know least.
4. Check it against the hard constraints in `AGENTS.md`: local inference, approval for side effects, private binding, TypeScript, untrusted content as data.
5. List the contract, migration, recovery and rollback impact.
6. For read-only assignments return a proposal to the writer. Writers prepare the spec from the [template](../../../docs/development/templates/spec.md). Record a non-trivial choice as an ADR with status **proposed**; only the owner accepts one.

Stop for the owner when the choice changes a hard constraint, a trust boundary, cost, or a phase gate.

Related: [boundary discipline](../principle-boundary-discipline/SKILL.md), [subtract before you add](../principle-subtract-before-you-add/SKILL.md).
