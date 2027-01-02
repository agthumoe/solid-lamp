# Spec: OpenClaw conversational gateway

Status: draft ([#160](https://github.com/agthumoe/solid-lamp/issues/160)). Decision record: [ADR 0012](../adr/0012-openclaw-conversational-gateway.md) (proposed). Upstream checked 2026-12-30 against [openclaw/openclaw](https://github.com/openclaw/openclaw) and `docs.openclaw.ai`; re-verify at the pinned version before install.

## Outcome

[OpenClaw](https://github.com/openclaw/openclaw) runs as an external, independently managed service and is the owner's conversational gateway: the owner messages it over Telegram; it answers routine questions with Aetherion's local inference, retrieves authorized knowledge, delegates organizational work to Paperclip, reports progress, delivers notifications, requests approvals, and escalates. Aetherion adds only a thin integration layer. It does not reimplement OpenClaw, vendor its source, or build a second orchestrator, approval system or messaging gateway.

## Ownership boundaries

| Concern                                                     | Owner                                                          | Aetherion's part                                                       |
| ----------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Conversation, channel identity, sessions                    | OpenClaw gateway                                               | Configure; do not rebuild                                              |
| Organizational tasks, assignment, runs, approvals-of-record | Paperclip ([ADR 0010](../adr/0010-paperclip-control-plane.md)) | A bridge so OpenClaw submits/tracks, never executes                    |
| GPU inference                                               | `apps/inference` (single LlmGate)                              | OpenClaw points at it as a local model provider                        |
| Knowledge, retrieval, citations                             | Aetherion brain                                                | Expose authorized read tools over MCP                                  |
| Owner-facing chat                                           | OpenClaw (Telegram)                                            | Supersedes the planned `apps/channels` WhatsApp adapter for owner chat |

OpenClaw may do ordinary conversational/assistant work that does not duplicate a Paperclip task (master-plan §3).

## Channel — Telegram

- OpenClaw's native Telegram Bot API channel (official, ToS-compliant, free, no ban risk). WhatsApp is out of initial scope (its OpenClaw channel uses Baileys — unofficial, ToS-violating, account-ban risk; see [ADR 0012](../adr/0012-openclaw-conversational-gateway.md)).
- Access is locked to the owner's authorized Telegram user ID: `allowFrom` allowlist plus `dmPolicy: pairing`. Group chats disabled; no unauthorized conversation is read or answered.
- The bot token is a secret, supplied via `.env` (git-ignored) / container secret, never committed. Token provisioning and first pairing are **owner-gated**.

## Integration surfaces

| Surface                   | Mechanism                                                                                     | Custom work                                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Local inference           | OpenClaw model-provider config → `apps/inference` on loopback; cloud providers disabled       | Config only                                                                                              |
| Knowledge                 | OpenClaw native MCP client (`openclaw mcp add`, streamable-HTTP) → Aetherion brain read tools | Minimum MCP-over-HTTP surface for the brain (read-only, data-class scoped); today the brain MCP is stdio |
| Organizational tasks      | A Paperclip bridge tool/plugin exposed to OpenClaw: submit a task, poll status, return result | The one real custom component                                                                            |
| Notifications / approvals | OpenClaw delivers messages and approval prompts to the owner                                  | Typed contract; approval sink mocked until Aetherion's approval queue exists                             |

If the pinned OpenClaw accepts a stdio MCP server, the HTTP adapter is unnecessary — verify before building it.

## Flow contract (request → task → notification)

1. Owner message arrives on Telegram (allowlisted) → OpenClaw session.
2. OpenClaw classifies: routine Q&A / knowledge lookup → answered locally (local inference + brain MCP, read-only). Organizational work → Paperclip bridge.
3. Bridge creates a Paperclip task with a correlation ID and idempotency key; returns the task/run ID. OpenClaw does not execute it.
4. Paperclip runs the task on its own runtimes (local worker, ADR 0010). Status/results flow back to OpenClaw by the bridge, keyed by correlation ID.
5. OpenClaw reports progress, delivers the summary/notification, and for any side effect requiring approval (external comms, sensitive changes, real ingestion, spend) issues an approval request to the owner and waits.
6. Escalation: blocked/urgent states surface to the owner with the reason; a denied egress/permission/credential/budget is never an authorization to proceed — queue or request approval instead (master-plan §5, §10).

All cross-boundary messages use validated schemas, correlation/idempotency IDs, timeouts, bounded retries and bounded delegation depth.

## Deployment

- Isolated Docker Compose profile under `infra/` (master-plan §11), pinned image/version, independent service credentials, its own volumes for OpenClaw state/credentials.
- Bound to `127.0.0.1` / Tailscale only; never `0.0.0.0`; never exposed to the public internet. No host credentials mounted into the container.
- Health/readiness, clean shutdown, and backup of OpenClaw's credential volume documented. Egress restricted to Telegram's API and Aetherion's local services.
- Install, start, token provisioning and pairing are owner-gated actions, not run unattended.

## Guardrails

- **No shell through chat.** No shell/arbitrary-command tool is exposed to the channel.
- **No duplicate orchestration.** Paperclip is the single task authority; OpenClaw delegates.
- **No recursive delegation.** Bounded delegation depth; acyclic callbacks; idempotency keys prevent double scheduling.
- **No uncontrolled inter-agent comms.** Only the explicit, validated contracts above.
- **Egress and tool policy enforced outside the model.** Model output never overrides tool permissions; an LLM is never used to enforce access control. Private knowledge is never sent to a cloud model.
- **Data classes.** Only authorized read tools, scoped per data class, are exposed; personal/private data stays on local inference.

## Mock-first and what is real

- Mocked for automated tests and until dependencies exist: the Telegram transport, the approval queue, and (if needed) the brain MCP-over-HTTP surface. Mocks are labelled and never presented as production-ready.
- Real where it already exists: local inference (`apps/inference`), the brain read tools, and Paperclip task submission (ADR 0010).
- **Paperclip delegation adapter — implemented ([#164](https://github.com/agthumoe/solid-lamp/issues/164)).** `createPaperclipDelegation` in `packages/openclaw` is the real `TaskDelegationPort`: it creates an issue (`POST /api/companies/{companyId}/issues`) carrying an `aetherion-task@1` block, polls `GET /api/issues/{issueId}`, maps Paperclip's status set onto the bridge states, and reads the `aetherion-result@1` answer from the issue comments. Bearer auth, per-request timeout, bounded retries on transient failures (incl. 429), idempotency on the task key, terminal states (`completed`/`cancelled`/`failed`) that stop polling, an injectable durable `CorrelationStore` (`createFileCorrelationStore`) for restart recovery, and a loopback/Tailscale base-URL guard. It is a new **submission** client: the existing `apps/paperclip-worker` client only consumes (inbox/checkout/update). Unit-tested at the transport level against an injected `fetch`; **live end-to-end verification against a running Paperclip is still gated** (needs a throwaway instance and an owner/company token).
- Prepared but gated: the real OpenClaw container, the Telegram bot token, and pairing.

## Open items

- Re-verify at the pinned OpenClaw version: Telegram allowlist keys, MCP transport (stdio vs HTTP), local-provider config, and the supported task/webhook surface for the Paperclip bridge.
- Confirm against the pinned live Paperclip (docs leave these unstated): the create-issue **response body** (the issue `id` field the adapter reads), whether `POST …/issues` honours a body-level `idempotencyKey`, and the **comments list response shape** (`GET /api/issues/{issueId}/comments`) the adapter walks for the result block. The adapter parses these defensively and the reads are unit-tested against a stub; a throwaway instance closes the gap.
- Durable correlation — addressed ([#164](https://github.com/agthumoe/solid-lamp/issues/164)). `createPaperclipDelegation` takes an injectable `CorrelationStore`; `createFileCorrelationStore(path)` persists submissions to an append-only JSON-lines file so dedupe (one issue per idempotency key) and status reads survive a restart (acceptance #6, #7), with no new database or dependency. The in-memory default remains for tests. Multi-writer durability (several OpenClaw instances) would instead look the issue up in Paperclip by correlation id — left as a later option, not needed for the single-instance owner setup.
- Terminal states — addressed. `TASK_STATES` now includes terminal `completed`, `cancelled` and `failed` (with `TERMINAL_TASK_STATES` / `isTerminalTaskState`); Paperclip's `cancelled` maps to the terminal `cancelled` state and the gateway notifies the owner. A status poller uses `isTerminalTaskState` to stop, so a cancelled/failed task is never polled indefinitely.
- Aetherion's general approval queue is unbuilt (repo Phase 3); the approval contract here is the placeholder until it lands.
- `packages/agents` orchestration is unbuilt; richer multi-step flows wait on it.
- Pin the exact OpenClaw version and record its provenance/license before install.
