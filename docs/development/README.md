# Aetherion development handbook

Status: adopted standards, 2026-10-13. Delivery task: [#1](https://github.com/agthumoe/solid-lamp/issues/1). Application enforcement is implemented in the phase shown below; a documented rule is not a claim that the application exists.

Read AGENTS → STATUS → PLAN → this index → the relevant guide before editing. Every change needs a GitHub issue with scope and acceptance criteria. Record architecture changes in an ADR and feature behavior in a spec before implementation.

| Guide                                       | Covers                                                       | Enforcement begins                                        |
| ------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------- |
| [System architecture](../ARCHITECTURE.md)   | Processes, ports, data stores, core flows, trust boundaries  | Phase 1                                                   |
| [Structure and conventions](structure.md)   | Folder layout, naming, code conventions, import rules        | Phase 1                                                   |
| [Templates](templates/README.md)            | Copyable, type-checked layer templates                       | Now (`.ts`); `.md` when libraries are installed           |
| [Architecture and API](architecture-api.md) | SOLID, dependency direction, patterns, TypeScript, contracts | Phase 1                                                   |
| [Frontend and state](frontend-state.md)     | Small components, React hooks, Query, Zustand, SSR           | Phase 4; foundation planned in Phase 1                    |
| [Database and migrations](database.md)      | Drizzle, SQL history, locks, versions, restore               | Phases 1–2                                                |
| [AI engineering](ai.md)                     | Local inference, tools, approvals, evaluation                | Phases 1–3                                                |
| [AI orchestration](ai-orchestration.md)     | Agents, graphs, nodes, tools, prompts, LlmGate client        | Phases 1–3, 7                                             |
| [Testing](testing.md)                       | Test levels, fakes, determinism, layout, commands            | Phase 1                                                   |
| [Operations](operations.md)                 | 12 factors, logs, debugging, runbooks                        | Phase 1 baseline; Phase 8 automation                      |
| [Delivery](delivery.md)                     | GitHub tasks, branches, reviews, definition of done          | Now                                                       |
| [Quality gates](quality-gates.md)           | Husky hooks, `pnpm verify`, equivalence to the retired CI    | Now                                                       |
| [Agent runtimes](agent-runtimes.md)         | Adapters, subagents, data rule for cloud-backed CLIs         | Now                                                       |
| [Worktrees](worktrees.md)                   | One writer per issue, branch and worktree                    | Now                                                       |
| [Handoffs](handoffs.md)                     | Continuing work across agents and vendors                    | Now                                                       |
| [MCP templates](templates/mcp/README.md)    | Inactive client configuration templates                      | Now                                                       |
| [Examples](examples.md)                     | Query/mutation, components, selectors, safe SSE lifecycle    | Reference now; typecheck when frontend dependencies exist |
| [Compliance evidence](compliance.md)        | Implemented gates, evidence and future applicability         | Now                                                       |
| [Skills and references](skills.md)          | Pinned open-source skills, applicability, updates            | Now                                                       |

## Non-negotiable review rules

- Local Ollama inference only; private service bindings; untrusted source content remains data.
- One responsibility per component/use case; explicit dependency direction; validate I/O at boundaries.
- No application DB query in a route or React component; no HTTP/framework dependency in pure domain rules.
- One owner per state value. Never mirror Query data into Zustand or redundant useState.
- No unreviewed destructive schema change, automatic `drizzle-kit push`, or migration on every worker startup.
- Every approval binds to an immutable action and one durable execution key. Reject/replay/restart paths are tested.
- Production logs are structured and redacted; private prompts, notes, email, tokens and credentials stay out of logs.
- PRs name their issue, explain behavior, show relevant checks and disclose checks not run.

## Enforcement roadmap

Strict TypeScript, typed ESLint/hooks, formatting, config/HTTP schemas, safe diagnostic logging, and source-boundary/size gates are now enforced by `pnpm check`. Phase 1 extends them to the application and adds Vitest, DB schema-drift/migration tests and API contract tests. Choose and pin exact compatible dependency versions then; this handbook does not install future runtime libraries.

Phase 2 adds vector-version/search, path-boundary, incremental-ingestion and restore tests. Phase 3 adds graph/tool/approval/restart/SSE tests. Phase 4 adds component accessibility, Query/Zustand ownership review, hook linting, component size checks and Playwright. Phase 8 automates operational recovery and retention. Issue exceptions need an owner, reason, and follow-up date; do not permanently suppress checks to bypass a failing design.
