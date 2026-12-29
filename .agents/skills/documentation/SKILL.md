---
name: documentation
description: Write or correct documentation, specs, ADRs, status or handoffs in this repository. Use when behavior, commands, contracts or project state change.
---

# Documentation

- `AGENTS.md` is the only governance source. `CLAUDE.md` and `GEMINI.md` import it; do not copy rules into them.
- Check each fact against code, command output or GitHub before you write it. Say "planned" for what does not exist.
- One fact has one home. Link to it elsewhere.

| Change | Update |
| --- | --- |
| Current state, next step, blocker | [STATUS](../../../docs/STATUS.md) or the workstream STATUS |
| Phase item or decision | [PLAN](../../../docs/PLAN.md) |
| Architecture choice | A new ADR; do not rewrite an accepted one |
| Behavior or contract | Its spec in [specs](../../../docs/specs/), in the same PR |
| Root command | `AGENTS.md` command table and the `Makefile` |
| Agent role | `.agents/agents/`, then `pnpm agents:sync` |

Keep historical records as they are; mark them superseded with a link. Write short sentences and exact commands. Put no private data in this public repository. Run `pnpm docs:check` and `pnpm format:check`.
