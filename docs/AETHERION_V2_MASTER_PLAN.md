# Aetherion OS 2.0 — Master Plan

**Repository:** https://github.com/agthumoe/solid-lamp  
**Document purpose:** enduring architecture, requirements, constraints, and migration roadmap  
**Revision:** 2026-12-30  
**Status:** active migration; owner reports having run implementation prompts 1–4. Their actual completion and verification must be reconciled against the repository.

## 1. Mission and interpretation

Evolve the existing Aetherion OS into a persistent, self-hosted, hybrid local/cloud AI workforce for software engineering, personal operations, research, and daily assistance.

This is an incremental migration, not a greenfield rewrite. Preserve working code, regression tests, project history, approved safety gates, and useful architecture decisions.

This document describes the target, not the implementation status. Read AGENTS.md first for repository governance, then this document, current ADRs, PLAN.md, STATUS.md, TRACKING.md, and issue evidence. If any conflict exists, document it and reconcile the affected artifacts before changing implementation. Owner-approved security and access restrictions remain in force.

Do not re-run previously completed phases solely because this file was added later. Reconcile each phase using actual code, current branch and working-tree state, exact-commit test evidence, and integration results. Do not silently overwrite uncommitted changes. Do not declare a phase complete merely because a prompt was executed.

## 2. Architectural principles

- Self-hosted and open-source first; avoid additional recurring software costs.
- Deterministic automation before LLM inference.
- Local LLMs first for suitable routine tasks and restricted personal information.
- Use authorized cloud coding agents for work that genuinely benefits from their capabilities.
- Provider-independent roles and contracts; validate supported authentication and usage terms.
- One authoritative owner for each responsibility, with explicit integration boundaries.
- Preserve established SOLID, KISS, DRY, YAGNI, strict TypeScript, and spec-first development practices.
- Event-driven execution, bounded concurrency, failure recovery, auditable outcomes, and human approval for sensitive effects.
- Adopt existing platforms rather than rebuilding their functionality. Add services only when justified by a concrete requirement.

## 3. Target architecture and ownership

| Component                      | Authoritative responsibility                                                                                                | Does not own                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Paperclip                      | Organization, persistent agent identities, reporting lines, organizational tasks, assignment, execution records, governance | Knowledge ingestion, GPU inference, external integration workflows       |
| OpenClaw                       | Conversational assistant, channel identity, owner-facing communication and status                                           | Independent execution of organizational tasks already owned by Paperclip |
| n8n Community                  | Scheduled and event-driven integration workflows, deterministic transformations, connector actions and delivery triggers    | A second organizational task board or GPU scheduler                      |
| Aetherion Core                 | Private knowledge, ingestion, retrieval, citations, local model catalog and inference, internal knowledge APIs and MCP      | A competing workforce management platform                                |
| Claude Code, Codex, Gemini CLI | Authorized agent execution, engineering and research work                                                                   | Independent authoritative organizational task state                      |
| GitHub                         | Repository, issues, PRs and source-control history                                                                          | Hosted CI/CD or a parallel agent scheduling authority                    |
| LangGraph.js (optional)        | Specialized stateful workflows requiring custom orchestration                                                               | Replacement of Paperclip or n8n without a specific accepted ADR          |
| Langfuse (optional)            | Supported tracing, evaluation and cost visibility                                                                           | Mandatory production dependency before a demonstrated need               |

Logical flow:

```mermaid
flowchart TB
    U[Owner] --> O[OpenClaw]
    E[Email, calendar, GitHub, public events] --> N[n8n]
    O --> P[Paperclip control plane]
    N --> P
    P --> R[Policy-aware runtime selection]
    R --> C[Claude Code]
    R --> X[Codex]
    R --> G[Gemini CLI]
    R --> L[Aetherion local execution]
    N --> L
    O --> L
    C --> M[Authorized MCP tools]
    X --> M
    G --> M
    L --> B[Aetherion brain and inference]
    M --> B
    P --> O
    N --> O
```

The diagram expresses logical boundaries, not a claim that native integrations are already available. Verify current official documentation, versions, and supported adapters before implementing each connection. Use APIs, webhooks, native adapters, SDKs, ACP, or MCP as appropriate. Introduce a thin custom bridge only for verified gaps. Do not scrape terminals when supported structured interfaces are available.

Paperclip owns organizational assignments. n8n owns its workflow execution. Aetherion's existing BullMQ workers retain knowledge-ingestion job ownership. OpenClaw may execute ordinary conversational/assistant work that does not duplicate a Paperclip task. Avoid cyclic callbacks, double scheduling, and competing supervisors. Use correlation IDs, idempotency keys, and explicit handoff results.

## 4. Existing Aetherion foundation

Preserve and extend the existing application and package boundaries where actual inspection confirms them:

- apps/api: Fastify, validated contracts, health/readiness, protected brain routes.
- apps/inference: Ollama adapter, local inference RPC, streaming and embedding profiles.
- apps/worker: BullMQ/Redis document ingestion, watchers and transactional outbox.
- apps/mcp: existing read-only brain tools.
- packages/brain: parsing, chunking, retrieval and evaluation.
- packages/db: Drizzle, PostgreSQL and pgvector migrations.
- packages/llm: LlmGate, model selection, inference client, deadlines and cancellation.
- packages/shared: validation, shared contracts, config and safe logging.

Keep the single GPU inference authority and existing queue. Do not create another independent Ollama connection path that bypasses LlmGate for Aetherion-managed inference. Keep model inference separate from full coding-agent execution contracts.

Continue the existing Phase 2 knowledge and recovery work; reconcile stale phase records. Real-vault ingestion remains gated on owner approval and verified safety/recovery acceptance criteria. Preserve the existing version-bound embedding and citation semantics, including stale-reference handling.

Review all dependencies, open defects, integration tests and migrations before changing architecture. Resolve required security fixes without introducing broad unrelated rewrites.

## 5. Hybrid runtime and routing policy

Route tasks by capability, evidence, complexity, data sensitivity, execution cost, resource availability, deadlines, and permission.

| Task                                                                                                                       | Default                                                                          |
| -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Exact filters, schedules, deduplication, deadline checks, structured transformations                                       | Deterministic n8n/function                                                       |
| Email triage, classification, tagging, extraction, routine summaries, priority recommendations, simple knowledge synthesis | Local inference                                                                  |
| Semantic search and document embeddings                                                                                    | Existing local inference/brain                                                   |
| Personal restricted-content processing                                                                                     | Local-only by default                                                            |
| Complex architecture, debugging, code implementation and cross-review                                                      | Authorized Claude Code, Codex or Gemini CLI                                      |
| Complex public research and reasoning                                                                                      | Authorized capable runtime with suitable research tools                          |
| Legal, immigration, financial or security-critical conclusions                                                             | Evidence-grounded specialist workflow; human verification/approval as applicable |

Reuse existing model catalog and benchmark evidence. Previously retained models include Qwen chat/coder and embedding models; inspect current configuration and model availability rather than changing bindings or downloading models automatically. Evaluate a smaller local model for routine structured-output tasks before enabling it.

The router shall return a typed route decision, reason codes, selected execution mode, required policy checks, and allowed fallback. Prefer deterministic execution first; then use a suitable local model; then authorized cloud execution when justified.

A local quality failure may trigger bounded retry, a stronger approved local model, or policy-permitted escalation. A denied egress policy, permission violation, missing credential, or exhausted budget is not authorization to fall back. Queue, report blocked, or request approval instead.

Use validated input/output schemas, timeout and cancellation, bounded retries, evaluation fixtures, runtime health, and audit records. Model-generated content never overrides tool permissions. Do not use an LLM to enforce access control.

## 6. Agent organization

Maintain a canonical runtime-independent registry. Define all roles, then activate them progressively according to demonstrated need.

- **Executive:** Chief of Staff, Personal Executive Assistant.
- **Management:** Product Manager, Project Manager, Engineering Manager, Business Analyst.
- **Engineering:** Solution Architect, Frontend Engineer, Backend Engineer, UI/UX Designer, Database Engineer, Infrastructure Engineer, DevOps Engineer, QA Engineer, Security Engineer, Independent Code Reviewer.
- **Personal operations:** Email Assistant, Calendar Assistant, Notification Agent, Daily Briefing Agent, Knowledge Manager.
- **Research:** Research Analyst, Technology Intelligence Agent, Career Opportunity Agent, Immigration Monitoring Agent.

Each role defines ID, reporting line, responsibilities, prohibited actions, required tools, permitted runtimes, memory scope, data classification, input/output contracts, definition of done, budget/concurrency limits, escalation, approval requirements, and evaluation criteria.

Separate a persistent organizational role from temporary native subagents. Use selective delegation, not mandatory multi-agent execution for every trivial task. Do not equate increased parallelism with improved quality. Independent review should be used where its value justifies its cost.

## 7. Organizational workflow

Owner → Chief of Staff → Department Lead → Specialist.

Support sequential and dependency-aware parallel tasks, fan-out/fan-in, structured handoffs, persistent run state, cancellation, bounded retry and delegation depth, conflict resolution, budget exhaustion, and human approval.

Maintain task ID, correlation/run ID, parent/dependency IDs, assigned role, execution runtime, status, outputs/artifacts, and verification evidence. Prefer Paperclip's native equivalents when available.

Engineering flow: requirements and acceptance criteria → architecture/API contracts → bounded independent implementation tasks → QA/security and independent review → integrated verification → PR → owner-authorized merge.

Every agent owns a clearly scoped worktree or file set. Use independent reviewers where appropriate, preferably a different model/runtime for consequential changes when available. Require reproducible evidence for blocking findings. Do not endlessly debate subjective preferences; use bounded review cycles and explicit acceptance criteria.

## 8. Cross-runtime governance and skills

AGENTS.md is the canonical repository-level development policy. CLAUDE.md and GEMINI.md should reference or derive from canonical governance using verified runtime conventions, not create divergent copies.

Maintain canonical agent role definitions and portable skills; adapt runtime-native agent/skill/MCP configuration only where needed. Validate the actual supported Claude Code, Codex and Gemini configuration formats. Do not assume identical subagent, tool or permission capabilities.

Preserve existing project-local skills, provenance, licenses, integrity checks, and development standards. Integrate pstack where supported; adapt unsupported operations transparently rather than claim commands are portable.

Skills should cover architecture and ADRs, requirements, decomposition, engineering specialties, debugging, testing, code/security review, local verification, issue/PR workflow, worktree coordination, handoffs, integration development, privacy, evaluation, and documentation. Each skill has a trigger, procedure, expected outputs, verification, escalation and stop condition.

Maintain consistency checks across canonical policies, runtime files and skills. Read current STATUS/PLAN and issue ownership before working; update handoff evidence after meaningful work.

## 9. Local quality gates — no hosted CI/CD

The owner explicitly chooses local verification instead of hosted CI/CD for this personal repository.

Preserve the comprehensive existing pnpm verification suite. Maintain one canonical command set and consistent Makefile/package.json/documentation entries.

- Husky pre-commit: staged formatting/lint, fast applicable validation and secret detection.
- Husky pre-push: full canonical checks, unit and contract tests, applicable integration tests, architecture boundaries, configuration, docs and skill integrity.
- Integration checks that cannot execute because dependencies are absent must be reported as incomplete; required gates fail closed rather than falsely pass.
- Agents run checks and record exact commit/worktree evidence before pushing. Do not bypass hooks with --no-verify, HUSKY=0, or unapproved alternate paths.
- Remove/disable hosted CI/CD only after equivalent local commands are verified. Reconcile obsolete required GitHub status checks without unnecessarily weakening branch governance.
- Preserve issue-first delivery, PR reviews, protected main, and owner authorization before merging. Never force-push main.
- Document exact owner action for settings changes that require authorization or permissions unavailable to the agent.

Hooks are a local quality mechanism, not tamper-proof independent enforcement. Repositories and worktrees must correctly initialize hooks; verify hooks reject representative failing changes. Support manual, reproducible deployment commands.

## 10. Security, data and cost boundaries

Default-deny role permissions, least-privilege credentials, secure service authentication, private network bindings, isolated worktrees and execution environments, safe logs, redaction, and audit trails.

Separate personal and employer contexts, repositories, credentials and data. Do not access corporate services without authorized integration paths.

Treat email, notes, retrieved text, web pages, and tool output as untrusted data. Enforce tool invocation and data egress policies outside model prompts. Private knowledge retrieval does not authorize transmission to any cloud provider. Apply explicit source/data classification and agent-scoped knowledge permissions before retrieval or cloud handoff.

Keep organizational task state, private agent session memory, shared knowledge, and preferences distinct. Store memory only through authorized APIs with provenance, retention, access scope and deletion controls.

Require human approval for sending external communications, sensitive credential/security changes, real private source ingestion, production deployments, purchases, enabling paid API usage, and destructive actions. Record exactly what was authorized and enforce bounded approval scope.

Use existing Claude Code/Codex/Gemini entitlements only through officially supported authentication and permitted automation. Validate provider terms and limits; keep paid fallback disabled by default. Do not use third-party adapters to circumvent subscription rules or rate limits. Stop or queue when allowance is exhausted.

## 11. Infrastructure and operations

Retain existing WSL/Linux-compatible pnpm and Docker Compose design. Use official supported deployment methods, pinned versions, explicit environment templates, private networking, and independent database credentials/schemas for vendor services. A shared database server does not imply shared internal tables.

Provide compose profiles or equivalent documented installation for:

- Aetherion core and local Ollama inference.
- Paperclip control plane.
- OpenClaw gateway.
- n8n Community.
- Optional observability.

Keep coding runtimes on appropriately isolated host/runner environments. Never mount unrestricted host credentials into all containers. Do not expose loopback services directly to the internet. Document supported remote access separately.

Include health/readiness, diagnostics, resource requirements, backup/restore, restart, manuals, clean shutdown, and dependency ownership. Avoid Kubernetes or additional message brokers unless an accepted ADR demonstrates the need.

## 12. Personal operations

Prepare importable, version-controlled n8n workflows and relevant agent roles for morning and evening briefings, email classification, draft replies, calendar monitoring, meeting preparation, reminders, GitHub/CI-free project activity, public technology/career research, immigration public-information monitoring, and weekly reviews.

Use America/Chicago as the configurable initial timezone. Apply urgency rules, notification deduplication, quiet hours, no-change suppression, retries, input validation, and approval checkpoints.

OpenClaw is the initial conversational interface and owner-facing gateway; prepare Telegram first and other authorized channels later. n8n should submit organizational work to Paperclip, not spawn duplicate independent tasks. Use mock connectors until the owner supplies credentials and permission.

> Decision (2026-12-30, [ADR 0012](adr/0012-openclaw-conversational-gateway.md), [#160](https://github.com/agthumoe/solid-lamp/issues/160)): adopt the external [OpenClaw](https://github.com/openclaw/openclaw) project as an independently managed service (not reimplemented or vendored), integrated via a thin layer, deployed as an isolated Docker Compose service. Telegram is the first channel via OpenClaw's native Bot API; WhatsApp is deferred because OpenClaw's WhatsApp channel uses Baileys (unofficial, ToS-violating, account-ban risk). See the [openclaw-gateway spec](specs/openclaw-gateway.md).

## 13. Roadmap and handoff

The owner reports running prompts 1–4. Before continuing, inspect actual state and record evidence, rather than assuming all four are accepted.

| Prompt | Scope                                                                    | Required evidence                                                                                    |
| ------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| 1      | Architecture migration and repository audit                              | Migration ADR, current inventory, plan and issue reconciliation                                      |
| 2      | Governance, skills, cross-runtime compatibility, Husky, CI/CD retirement | Canonical instructions, runtime configs, hook tests, local verification, remaining settings blockers |
| 3      | Hybrid local/cloud routing                                               | Existing inference preserved, typed policy decisions, routing/evaluation and failure tests           |
| 4      | Paperclip integration and organization                                   | Native adapters verified where authorized, role registry, actual task lifecycle evidence             |
| 5      | OpenClaw assistant and communications                                    | Authenticated request → task → status/notification, no duplicate orchestration                       |
| 6      | n8n automation                                                           | Importable workflows, synthetic local-LLM briefing/triage, deduplication and approval evidence       |
| 7      | Shared knowledge and security                                            | Existing brain safety/recovery gates, MCP scopes, data-egress tests, synthetic acceptance            |
| 8      | End-to-end hardening                                                     | Cross-runtime engineering task, recovery, budget/approval tests, deployment and operational evidence |

For any earlier phase with missing evidence, create narrowly scoped follow-up issues and resolve its critical dependencies before proceeding. Do not restart an entire phase if only a small item is incomplete.

For each phase: inspect → scope and acceptance criteria → implementation → local verification → independent review where justified → fixes and acceptance → documentation and handoff.

## 14. Documentation and definition of done

Update all affected README, AGENTS, runtime instructions, CONTRIBUTING, architecture, PLAN, STATUS, TRACKING, build requirements, ADRs, specs, workstream handoffs, skills, command mirrors, environment templates, issue/PR templates and runbooks. Preserve original historical owner prompt and superseded ADRs; link replacement decisions rather than silently rewriting history.

Maintain STATUS.md as the current evidence-backed handoff; maintain PLAN.md as the phase tracker. Do not use this master plan to report transient counts or pretend planned capabilities are deployed.

The migration is accepted when existing Aetherion capabilities remain intact, local inference and routing work within policy, Paperclip owns organizational tasks, all three authorized coding runtimes share project governance, OpenClaw and n8n coordinate through documented contracts, authorized MCP retrieval works, local hooks enforce required checks, security and failure recovery are verified, and no unauthorized data egress or additional cost occurs.

Distinguish implemented, unit-tested, mocked integration, verified against a real service, and awaiting owner configuration. Any incomplete acceptance criterion remains explicit.
