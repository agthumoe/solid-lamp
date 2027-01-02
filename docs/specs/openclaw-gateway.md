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

| Surface                   | Mechanism                                                                                     | Custom work                                                                                                                                                                                    |
| ------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local inference           | OpenClaw model-provider config → `apps/inference` on loopback; cloud providers disabled       | Config only                                                                                                                                                                                    |
| Knowledge                 | OpenClaw native MCP client (`openclaw mcp add`, streamable-HTTP) → Aetherion brain read tools | Implemented: read-only Streamable HTTP surface (`apps/mcp` `http-main`, `pnpm dev:mcp-brain-http`), bearer-authenticated, private bind; reuses the stdio server's tools. Stdio server retained |
| Organizational tasks      | A Paperclip bridge tool/plugin exposed to OpenClaw: submit a task, poll status, return result | The one real custom component                                                                                                                                                                  |
| Notifications / approvals | OpenClaw delivers messages and approval prompts to the owner                                  | Typed contract; approval sink mocked until Aetherion's approval queue exists                                                                                                                   |

The pinned OpenClaw MCP client accepts both stdio and streamable-HTTP (verified against its docs). HTTP is used here because the isolated OpenClaw container reaches the brain across a private Docker network, not the host's loopback or a stdio pipe (ADR 0012); host loopback is not assumed reachable from the container. The HTTP surface binds a private address (loopback or Tailscale), requires a bearer token, and exposes only the read-only tools.

## Flow contract (request → task → notification)

1. Owner message arrives on Telegram (allowlisted) → OpenClaw session.
2. OpenClaw classifies: routine Q&A / knowledge lookup → answered locally (local inference + brain MCP, read-only). Organizational work → Paperclip bridge.
3. Bridge creates a Paperclip task with a correlation ID and idempotency key; returns the task/run ID. OpenClaw does not execute it.
4. Paperclip runs the task on its own runtimes (local worker, ADR 0010). Status/results flow back to OpenClaw by the bridge, keyed by correlation ID.
5. OpenClaw reports progress, delivers the summary/notification, and for any side effect requiring approval (external comms, sensitive changes, real ingestion, spend) issues an approval request to the owner and waits.
6. Escalation: blocked/urgent states surface to the owner with the reason; a denied egress/permission/credential/budget is never an authorization to proceed — queue or request approval instead (master-plan §5, §10).

All cross-boundary messages use validated schemas, correlation/idempotency IDs, timeouts, bounded retries and bounded delegation depth.

## Deployment

Prepared (draft, owner-gated) in [`infra/compose.openclaw.yml`](../../infra/compose.openclaw.yml) with [`infra/openclaw/`](../../infra/openclaw/README.md); the isolated-deployment and container→MCP reach-path decision is [ADR 0013](../adr/0013-openclaw-isolated-deployment.md).

- Isolated Docker Compose profile under `infra/` (master-plan §11), image pinned by digest (`ghcr.io/openclaw/openclaw:2026.12.27`, MIT), independent service credentials, its own volumes for OpenClaw state/credentials.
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

- Mocked for automated tests and until dependencies exist: the Telegram transport, the Paperclip bridge sink, and the approval queue. Mocks are labelled and never presented as production-ready.
- Real where it already exists: local inference (`apps/inference`), the brain read tools, the brain MCP-over-HTTP surface (`apps/mcp` `http-main`, read-only, bearer-authenticated, private bind), and Paperclip task submission (ADR 0010).
- Prepared but gated: the isolated OpenClaw compose + config (`infra/compose.openclaw.yml`, ADR 0013), and the mocked-Telegram bridge integration tests. The Telegram bot token, pairing, and the local-provider config stay owner-gated.

## Open items

- Re-verify at the pinned OpenClaw version: Telegram allowlist keys, local-provider config, and the supported task/webhook surface for the Paperclip bridge. MCP transport is settled: streamable-HTTP (see the integration surface above).
- Container reachability: the brain MCP HTTP bind must be reachable from the OpenClaw container over a private network without public exposure. The server validates its bind host as loopback or Tailscale; [ADR 0013](../adr/0013-openclaw-isolated-deployment.md) settles the reach-path as the host Tailscale interface (owner-approved, with firewall + ACL conditions). Tailscale is not yet installed on the host, so the live container→MCP check is pending. Host loopback is not assumed reachable from the container.
- Idempotency: the real Telegram→bridge adapter must derive the dedup key from the upstream Telegram identity (`update_id` / message timestamp), not a local receive clock, or a re-delivered update would submit the task twice. The mocked integration test fixes `receivedAt`, so it cannot catch a local-clock regression; verify at integration, and confirm the real Paperclip sink dedups on `idempotencyKey`.
- Aetherion's general approval queue is unbuilt (repo Phase 3); the approval contract here is the placeholder until it lands.
- `packages/agents` orchestration is unbuilt; richer multi-step flows wait on it.
- Pin the exact OpenClaw version and record its provenance/license before install.
