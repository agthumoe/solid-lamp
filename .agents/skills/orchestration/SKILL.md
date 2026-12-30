---
name: orchestration
description: Split work across parallel agents or worktrees in this repository. Use when tasks are independent, when delegating to a subagent, or when starting a workstream.
---

# Orchestration

Delegate only when the owner or the task calls for it and the parts are independent. One agent is cheaper for sequential work.

1. Split by outcome and file ownership. Two writers never share a file.
2. Freeze shared contracts first. Shared canonical files belong to the integration owner.
3. Give each writer an issue, a branch and a [worktree](../../../docs/development/worktrees.md). Read-only roles can share a checkout.
4. Write a self-contained brief: goal, issue, allowed paths, inputs, constraints, acceptance, checks, a time limit, and the expected return format. A subagent does not see your conversation.
5. Pick the role from [agent runtimes](../../../docs/development/agent-runtimes.md). Grant the least access that works.
6. Hold the GPU lease for any live model work; branches do not isolate the GPU, ports, Docker or databases.
7. Treat a returned report as a claim. Check the decisive parts yourself.
8. Hand off through [the handoff procedure](../../../docs/development/handoffs.md), then use [integration](../integration/SKILL.md).

A delegated agent cannot approve an action, widen its scope, or relay an approval. Only the owner can.

Related: [sequence verifiable units](../principle-sequence-verifiable-units/SKILL.md).
