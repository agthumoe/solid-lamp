# ADR 0012: Adopt OpenClaw as the owner-facing conversational gateway (Telegram-first)

Date: 2026-12-30. Status: **proposed**, not accepted. Tracking: [#160](https://github.com/agthumoe/solid-lamp/issues/160). Spec: [openclaw-gateway](../specs/openclaw-gateway.md). Related: [ADR 0010](0010-paperclip-control-plane.md) (Paperclip control plane), [ADR 0009](0009-policy-aware-execution-router.md) (routing), [ADR 0011](0011-adopt-2.0-master-plan-as-target.md) (2.0 target). Master plan: [§3, §5, §10, §11, §12](../AETHERION_V2_MASTER_PLAN.md).

Upstream checked 2026-12-30 against [openclaw/openclaw](https://github.com/openclaw/openclaw) and the official docs at `docs.openclaw.ai`; capabilities here are what those sources state, to be re-verified against the pinned version at install.

## Context

Master-plan Prompt 5 (§13) calls for OpenClaw as the owner-facing conversational assistant and communication gateway: receive requests, answer routine questions with local inference, delegate organizational tasks to Paperclip, retrieve authorized knowledge, report progress, deliver notifications, request approvals, escalate. OpenClaw (§3) owns conversational/channel identity but **not** independent execution of Paperclip-owned tasks.

OpenClaw is a real, external, MIT-licensed project (OpenClaw Foundation): a self-hosted personal AI assistant whose gateway connects chat channels to swappable model providers and to tools via MCP. The owner's direction (2026-12-30) is to **integrate the official project as an independently managed service** — not reimplement it, not vendor its source — and to build only a thin integration layer, using native OpenClaw and Paperclip capabilities wherever they exist.

Two constraints shaped the channel and deployment choices:

- **WhatsApp.** OpenClaw's WhatsApp channel uses Baileys, a reverse-engineered WhatsApp Web client — not Meta's official Business API. It violates WhatsApp's terms and risks suspension of the paired number; OpenClaw's own docs recommend a dedicated number. The owner chose Telegram instead.
- **Trust surface.** OpenClaw is a very new, very popular project; exposed gateways have been reported in the wild. It must run isolated and never be reachable from the public internet.

Aetherion already owns the pieces OpenClaw must not duplicate: Paperclip is the organizational task authority (ADR 0010); `apps/inference` is the single GPU/LlmGate authority; the brain owns knowledge and retrieval. The approval queue, `packages/agents` and MCP-over-HTTP are **not built yet** (see [ARCHITECTURE.md](../ARCHITECTURE.md)), so parts of the request→task→approval→notification loop must be mocked, clearly labelled, until those land.

## Decision (proposed)

1. **Adopt the external OpenClaw project as an independently managed service.** Do not reimplement it inside Aetherion or vendor its source. Pin a specific OpenClaw version; re-verify its capabilities at that version before relying on them.
2. **Telegram-first, via OpenClaw's native Telegram Bot API channel.** ToS-compliant, free, no ban risk. Lock access to the owner's authorized Telegram user ID (`allowFrom` + `dmPolicy: pairing`); disable group chats and any unauthorized conversation. **WhatsApp is deferred** out of initial scope with the Baileys rationale recorded.
3. **Deploy as an isolated Docker Compose service** (master-plan §11): its own profile in `infra/`, bound to loopback/Tailscale only, never `0.0.0.0`, no host credentials mounted, independent service credentials. Installation and the real Telegram bot token/pairing are **owner-gated** — nothing is installed or paired without an explicit go-ahead.
4. **Thin integration layer, native-first:**
   - **Knowledge** — expose Aetherion's authorized brain/knowledge MCP tools to OpenClaw via its native MCP client. The only new adapter is a minimum MCP-over-HTTP (streamable-HTTP) surface for the brain, read tools only, scoped to authorized data classes.
   - **Local inference** — configure OpenClaw to use Aetherion's local inference as its model provider; cloud providers stay disabled by default. Private knowledge is never sent to a cloud model.
   - **Paperclip** — the one genuinely custom bridge: a tool/plugin that lets OpenClaw _submit_ and _track_ Paperclip tasks (correlation and idempotency IDs, explicit handoff results). OpenClaw delegates; it does not execute organizational tasks itself.
   - **Approvals/notifications** — route approval requests and status to the owner through the gateway. Until Aetherion's approval queue exists, the approval sink is a mock with a typed contract; it is not marked production-ready.
5. **Guardrails (default-deny):** no shell or arbitrary-command tool is exposed through the chat channel. Paperclip remains the single task authority (no duplicate orchestration); delegation depth is bounded and callbacks are acyclic (no recursive delegation); inter-component messaging uses explicit, validated contracts only (no uncontrolled agent-to-agent chatter). Tool and egress policy are enforced outside the model prompt; model output never overrides tool permissions.
6. **Mock-first delivery.** Mock the Telegram transport and the Paperclip/approval/knowledge sinks for automated tests; prepare real connectivity with secure token handling behind the owner gate.

## Alternatives

- **Build an Aetherion-native gateway (`apps/channels`).** Rejected per owner direction and master-plan ownership: it duplicates OpenClaw and the plan's §3 boundaries. The previously planned `apps/channels` WhatsApp adapter is superseded for owner-facing chat by OpenClaw.
- **WhatsApp via Baileys now.** Rejected: ToS violation and personal-account ban risk.
- **WhatsApp Business Cloud API.** Deferred: needs a business account, is not OpenClaw's default, not free at volume, and cannot use the owner's personal account.
- **Install as a host-level daemon (`openclaw onboard --install-daemon`).** Rejected for weaker isolation; a system daemon with host access is a larger trust surface than a scoped container.
- **Let OpenClaw run organizational tasks directly.** Rejected: violates the Paperclip-owns-tasks boundary and invites duplicate orchestration.

## Consequences

- One owner-facing conversational surface, external and swappable, without a second orchestrator, approval system or messaging gateway inside Aetherion.
- A new trust boundary: an external service reaching Telegram's cloud and Aetherion's local services. It is isolated, loopback/Tailscale-only, egress-restricted, and owner-gated for install and pairing.
- Knowledge and inference integrate through native OpenClaw features; only the Paperclip bridge and a brain MCP-over-HTTP surface are custom.
- Some of the end-to-end loop (approval queue, richer orchestration) stays mocked until the dependent repo phases land; mocked parts are labelled and never presented as production-ready.
- `apps/channels` is reframed: OpenClaw owns owner-facing chat; any future non-OpenClaw channel work is separate.

## Evidence still needed

- Owner acceptance of this ADR and the [spec](../specs/openclaw-gateway.md) before any install or runtime code.
- Re-verification of OpenClaw's Telegram, MCP, local-provider and deployment behaviour against the pinned version (including whether it accepts a stdio MCP server, which would remove the HTTP-adapter need).
- A later owner go-ahead to install the container, and a separate one to provision the Telegram bot token and pair.
- Confirmation that the brain's authorized read tools can be scoped per data class before any cloud handoff path is ever enabled.
