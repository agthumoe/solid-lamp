# ADR 0009: Policy-aware execution router

Date: 2026-12-28. Status: **proposed**, not accepted. Tracking: [#142](https://github.com/agthumoe/solid-lamp/issues/142). Spec: [execution router](../specs/execution-router.md). Related: [ADR 0004](0004-domain-model-routing.md), [ADR 0005](0005-phase1-stack-and-topology.md).

## Context

Only local inference exists. The owner wants tasks to run without a model, on local Ollama, in a coding agent (Claude Code, Codex, Gemini CLI) or through a configured external API, chosen by policy. Private data must stay on this machine, and no paid API may be used automatically.

## Decision (proposed)

1. A new `packages/execution` holds the contracts, registry, policy, executor and adapters. `packages/llm` keeps the inference contracts. `apps/inference` and its `LlmGate` remain the only path to the GPU.
2. Routing is a pure function with stable reason codes. It returns the complete list of permitted runtimes, and execution cannot leave that list. Escalation is therefore bounded by the same policy decision.
3. The caller labels the data. Unlabelled data is `private`, and `private` never leaves the machine, whatever the config or approval says.
4. Inference tasks and agent tasks are separate types. An inference task never turns into an agent run.
5. An external API runs only when the request names it, and it is then the only candidate. None is configured.
6. Coding agents run as child processes with a built environment, an explicit permission mode and an approved workspace. All are disabled, and `egress_enabled` is false.
7. Downstream platforms use Ollama- and OpenAI-compatible routes on `apps/inference`, each with its own key, roles, priority and timeout. The routes do not exist until a client is configured.

## Alternatives

- **Router inside `packages/llm` or `apps/inference`:** one package fewer, but the process that owns the GPU would then also start coding agents and hold provider logins.
- **A gateway such as LiteLLM:** adds a second inference service, and its fallback feature is the behavior this ADR forbids.
- **Letting a model choose the runtime:** untrusted content could then influence where data goes (AGENTS constraint 5).

## Consequences

- AGENTS constraint 1 bans cloud model calls from runtime code. The adapters exist but stay disabled; enabling any of them needs the owner to change that constraint first.
- No approval authority exists yet. `isApproved` is a port, and until something implements it the answer is no.
- Agent file tools can read everything in the workspace. The check refuses a top-level `.env` file but does not scan the tree, so agents should get a clean worktree.
- The usage file supports one writing process.

## Evidence still needed

- `pnpm bench:routine` on a host with Ollama, before task-quality evidence, a smaller model or this ADR is accepted.
- One supervised run of each coding agent with its own home folder. The adapters are tested only with fake processes.
