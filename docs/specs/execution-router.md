# Spec: policy-aware execution router

Status: draft ([#142](https://github.com/agthumoe/solid-lamp/issues/142)). Decision record: ADR 0009 (proposed).

## Outcome

One typed entry point decides how a task runs: without a model, on local Ollama, in a coding agent, through an explicitly configured external API, or not at all. Every decision carries reason codes and can be traced.

## Boundaries

- `packages/execution` owns contracts, registry, policy, executor, usage ledger and runtime adapters. It reaches local models only through `InferenceClient`; `LlmGate` in `apps/inference` stays the only GPU authority.
- Inference tasks (messages in, text or JSON out) and coding-agent tasks (instruction and approved workspace in, report out) are separate contracts with separate runtime ports. Neither accepts the other's fields.
- `apps/inference` gains optional `format` and `maxTokens` request fields, and authenticated compatibility routes for downstream clients. It remains one service with one gate.
- No role binding changes. No public execution endpoint: owner auth does not exist yet.

## Data classes

| Class           | Meaning                                                     | Off-machine runtimes            |
| --------------- | ----------------------------------------------------------- | ------------------------------- |
| `public`        | Published or synthetic content                              | Allowed when the runtime allows |
| `approved-code` | Content of a repository on the approved list                | Coding agents only              |
| `internal`      | Not personal, not published                                 | Only with explicit approval     |
| `private`       | Vault, brain, email, finance, messages, or **unclassified** | Never                           |

The caller must supply the class from the data's source. A model never chooses it, and content never lowers it. The `private` row records the owner decision of 2026-12-28; approval cannot override it.

## Decision order

1. Validate the request. A missing data class becomes `private`.
2. If a registered deterministic handler covers the task type, use it.
3. Remove runtimes that fail a policy rule: data class, egress, disabled state, missing tool permission. Record a reason for each.
4. Remove runtimes that lack a capability, evidence, health, provider quota or budget. Record a reason for each.
5. Order what remains: local first, then authorized coding agents. An external API is considered only when the request names it, and then it is the only candidate.
6. If nothing remains, return `approval_required`, `blocked` or `unavailable`. `private` data always ends as `blocked`; its reason is `local_unavailable` when waiting for a local runtime would help.

## Execution rules

- At most two attempts per runtime and three per task, inside one deadline. Cancellation reaches the running attempt.
- Retry only transient failures, and never after a coding agent has started.
- A provider limit or login failure ends the task.
- Output is validated against the task's schema. A failed validation or quality check may escalate only to a runtime that was already eligible in the same decision.
- An external API is never a fallback or an escalation target.

## Coding agents

Disabled by default. Arguments are passed as an array without a shell, the prompt goes through stdin, and the environment is an allowlist. The workspace must resolve inside an approved root. The default mode is read-only; no permission-bypass flag is ever used, no brain MCP server is configured, and user and project settings are ignored where the CLI supports it.

## Traceability and usage

A trace holds the task ID, task type, data class, chosen runtime, reason codes, attempts, durations and token counts. It never holds prompts, output, paths or credentials.

## Acceptance

- Property test: no request with `private` data reaches an off-machine runtime under any health, budget or approval combination.
- Golden cases run against the real policy; adapters are tested with mock runtimes and a fake process runner.
- The routine-task benchmark (classification, summarization, extraction, prioritization, categorization, query routing, synthesis) runs against the bound `router` role and the retained smaller candidate on a host with Ollama. **Open:** this host has no Ollama, so acceptance and any activation wait for that run.

## Recovery

No production process calls the router yet, and the compatibility routes are not mounted unless a client is configured. Reverting the change restores current behavior.
