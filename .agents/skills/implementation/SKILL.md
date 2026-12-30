---
name: implementation
description: Implement a scoped, issue-linked change in this repository. Use when writing or changing application, script or configuration code.
---

# Implementation

1. Confirm an open issue, its acceptance criteria, the phase gate, and that you are on its branch in its worktree ([worktrees](../../../docs/development/worktrees.md)).
2. Read the spec and the nearest existing module. Follow its patterns and the [templates](../../../docs/development/templates/README.md).
3. Write the failing test first when behavior changes ([testing](../testing/SKILL.md)).
4. Make the smallest change that meets the criteria. Validate at boundaries with zod; keep domain code free of frameworks; return typed `Result` errors.
5. Refer to models by role, and send every generation through `LlmGate`. Never add a cloud model call to runtime code.
6. Pin new dependencies exactly and say why each is needed. Mirror new root scripts in the `Makefile`.
7. Run the narrow test while you work, then `pnpm check`.
8. Read your own diff before handing off. Remove debug code and unrelated edits.

Do not widen scope silently. Raise a separate issue for what you find on the way.

Stack guides, when relevant: [React](../react-best-practices/SKILL.md), [composition](../composition-patterns/SKILL.md), [Postgres](../supabase-postgres-best-practices/SKILL.md).

Model invalid states out of the domain. Validate once per trust boundary. Give mutable state one owner. Make retryable writes idempotent and retry only transient failures. Preserve errors and cancellation. Before adding a factory, wrapper or shared utility, identify the real boundary or repeated need. Remove dead paths after migrating internal callers.
