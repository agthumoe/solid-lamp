# OpenClaw gateway — isolated deployment (draft, owner-gated)

The owner-facing conversational gateway ([ADR 0012](../../docs/adr/0012-openclaw-conversational-gateway.md)), deployed as an isolated container ([ADR 0013](../../docs/adr/0013-openclaw-isolated-deployment.md)). Spec: [openclaw-gateway](../../docs/specs/openclaw-gateway.md).

**Status: prepared for review, not live.** Bringing it up needs the local-inference provider configured and the Telegram bot token + pairing — both owner-gated. Nothing here is installed, paired, or exposed without an explicit go-ahead.

## Files

- [`../compose.openclaw.yml`](../compose.openclaw.yml) — the hardened Compose file (digest-pinned OpenClaw `2026.12.27`, MIT; the image's built-in healthcheck `docker-healthcheck.js`, which probes `/healthz`; `cap_drop: [ALL]`; named volumes; Control UI on `127.0.0.1:18789` only).
- [`openclaw.json`](./openclaw.json) — read-only config: the brain MCP server over Streamable HTTP. The URL and bearer token are env-substituted (`${AETHERION_MCP_URL}`, `${MCP_TOKEN}`), never written literally.
- [`openclaw.env.example`](./openclaw.env.example) — copy to `openclaw.env` (git-ignored) and fill in. Holds the gateway token, Telegram bot token, brain MCP bearer token, and MCP URL.

## Networking (ADR 0013 §3)

The container cannot reach the host's loopback. The brain MCP (`pnpm dev:mcp-brain-http`) binds the host's **specific Tailscale IP** (`100.x`, allowed by `isPrivateHost` — never `0.0.0.0`, never a public/LAN IP); the container reaches it at `http://<host-tailnet-ip>:4010/mcp` via `AETHERION_MCP_URL`. No port is published beyond `127.0.0.1`; OpenClaw is never on a public interface. `MCP_TOKEN` / `AETHERION_MCP_URL` must only ever point at a loopback or Tailscale address — never a public one.

Restrict access at two layers (owner-applied, ADR 0013 conditions):

- **Tailscale ACL:** grant only the OpenClaw device/tag access to the MCP port; do not open it to all tailnet devices.
- **Host firewall:** allow `:4010` only on the `tailscale0` interface (and the Docker bridge subnet the OpenClaw container uses); deny it on every public/LAN interface.

The bearer token stays mandatory regardless (verified: unauthorized requests get `401`). **Prerequisite:** Tailscale must be installed and joined to the tailnet on this host first — it is not yet (STATUS "Blocked on owner"). Until then the endpoint config is ready but the live container→MCP check cannot run.

## Owner-gated bootstrap (do not run unattended)

1. Configure and start the brain MCP (host process) bound to the Tailscale interface:
   `AETHERION_MCP_HTTP_HOST=<host-tailnet-ip> AETHERION_MCP_HTTP_TOKEN=<secret> pnpm dev:mcp-brain-http`
2. `cp infra/openclaw/openclaw.env.example infra/openclaw/openclaw.env` and fill every value. `MCP_TOKEN` must equal the brain MCP's `AETHERION_MCP_HTTP_TOKEN`.
3. Onboard headless with the **local** provider (no cloud), then add Telegram from the environment and register the brain MCP server:
   ```
   docker compose --env-file infra/openclaw/openclaw.env -f infra/compose.openclaw.yml run --rm openclaw-cli \
     onboard --non-interactive --accept-risk --mode local --gateway-auth token \
     --gateway-token-ref-env OPENCLAW_GATEWAY_TOKEN --skip-channels --no-install-daemon
   docker compose --env-file infra/openclaw/openclaw.env -f infra/compose.openclaw.yml run --rm openclaw-cli \
     channels add --channel telegram --use-env
   ```
   Verify the MCP server: `... run --rm openclaw-cli mcp doctor brain --probe`.
4. Lock the channel to the owner's Telegram user id (`allowFrom` + `dmPolicy: pairing`); disable group chats.
5. Start the gateway: `docker compose --env-file infra/openclaw/openclaw.env -f infra/compose.openclaw.yml up -d openclaw-gateway`. Health: `curl -fsS http://127.0.0.1:18789/healthz`.

The local-inference provider block and the exact CLI flags are re-verified against the pinned version at install (ADR 0013 "evidence still needed"). Prompt 5 is complete only once a real Telegram→agent→Telegram flow succeeds.
