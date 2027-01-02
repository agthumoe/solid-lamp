# ADR 0013: Isolated OpenClaw deployment and the container→brain-MCP reach-path

Date: 2027-01-02. Status: **proposed**, not accepted. Tracking: [#168](https://github.com/agthumoe/solid-lamp/issues/168). Builds on [ADR 0012](0012-openclaw-conversational-gateway.md) (adopt OpenClaw as the gateway) and the [spec](../specs/openclaw-gateway.md). Related: the brain MCP-over-HTTP surface ([#166](https://github.com/agthumoe/solid-lamp/issues/166), merged).

Upstream checked 2027-01-02 against [openclaw/openclaw](https://github.com/openclaw/openclaw) and `docs.openclaw.ai`. The deployment artifacts are prepared for review; bringing the stack up is owner-gated (provider config and Telegram pairing), so the runtime claims here are re-verified at install.

## Context

ADR 0012 decided to run OpenClaw as an isolated Docker Compose service, loopback/Tailscale only, reaching Aetherion's local services and (for knowledge) the brain MCP surface. That surface now exists: a read-only MCP-over-Streamable-HTTP server (`apps/mcp` `http-main`, `pnpm dev:mcp-brain-http`) that **binds a private host validated by `isPrivateHost` — loopback (`127.0.0.1/8`, `::1`, `localhost`) or Tailscale (`100.64.0.0/10`, `*.ts.net`) only** — and requires a bearer token. A raw or public bind (`0.0.0.0`) is rejected at startup and by the compliance gate.

OpenClaw runs in a container. Its own image (MIT, `ghcr.io/openclaw/openclaw`, pinned here to `2026.12.27`) ships a Compose file with an `openclaw-gateway` service (gateway on `18789`, built-in `/healthz` healthcheck, `extra_hosts: host.docker.internal:host-gateway`) and an `openclaw-cli` one-shot service using `network_mode: "service:openclaw-gateway"`. Telegram is added natively (`channels add --channel telegram --use-env`, token from the environment). The MCP client is configured through `openclaw.json` (`mcp.servers.<name>` with `transport: "streamable-http"` and an `Authorization: Bearer ${MCP_TOKEN}` header, the token supplied by env, never written literally).

**The problem:** a container's `127.0.0.1` is the container, not the host. The brain MCP binds the host's loopback or Tailscale interface. The host's loopback is unreachable from the container (host-gateway routes to the host's bridge IP, not its loopback). So the container needs a compliant, private way to reach the MCP — without relaxing the `isPrivateHost` bind policy and without any public exposure. This is the one material decision in the deployment.

## Decision (proposed)

1. **Pin OpenClaw to `ghcr.io/openclaw/openclaw:2026.12.27` by digest** (`sha256:d79d3e56…`, the current stable, equal to `latest` on 2027-01-02). License: MIT (OpenClaw Foundation). Re-verify capabilities at this version before relying on them.
2. **One hardened Compose file, `infra/compose.openclaw.yml`**, separate from the backing-services compose: digest-pinned image, `cap_drop: [NET_RAW, NET_ADMIN]`, `no-new-privileges`, `init`, a `/healthz` healthcheck, named volumes for state and auth, and the gateway's only published port bound to `127.0.0.1:18789` (the Control UI). No bridge/MSTeams ports are published. No host networking, no privilege, no Docker socket.
3. **Reach the brain MCP over the host Tailscale interface (recommended path).** The brain MCP runs as a host process bound to the host's Tailscale IP (`100.x`, allowed by `isPrivateHost`); the OpenClaw container connects to `http://<host-tailnet-ip>:4010/mcp`. The URL is supplied to `openclaw.json` as `${AETHERION_MCP_URL}` (env-substituted), so the reach-path is a one-line change and nothing is hard-coded. This keeps Aetherion as host processes (matching `infra/` today), stays within the `127.0.0.1`-or-Tailscale hard constraint, and adds no public exposure. The one thing to verify at install is that the container can route to the host's tailnet IP (host firewall / Tailscale ACLs) — a live check, not a code change.
4. **Secrets live outside Git.** The gateway token, the Telegram bot token, the brain MCP bearer token, and `AETHERION_MCP_URL` come from an env file that is git-ignored (`infra/openclaw/openclaw.env`), with a committed `openclaw.env.example`. The brain MCP bearer token here must equal the server's `AETHERION_MCP_HTTP_TOKEN`.
5. **Local inference only.** The model provider is Aetherion's local inference (Ollama via `apps/inference`); cloud providers stay disabled. The provider block is applied during the gated bootstrap/onboard step and must be re-verified against the pinned version (ADR 0012 evidence item); it is not fabricated here.
6. **Install and pairing stay owner-gated.** These artifacts are prepared and reviewed, but nothing is pulled-to-run, paired, or exposed without an explicit go-ahead. Mocked tests cover the bridge loop with Telegram represented by the channel fake.

## Alternatives

- **Containerize the brain MCP and share the gateway's network namespace** (`network_mode: "service:openclaw-gateway"`, bind `127.0.0.1`). Pure loopback, very clean — but the MCP must reach the brain API, which is **loopback-only by contract** (`isLoopbackHttpUrl`: `localhost`/`::1`/`127.x`). Inside the shared namespace `127.0.0.1` is not the host, so the MCP could not reach the host's brain API without also containerizing `apps/api` (and more of Aetherion). Rejected for this increment as a larger architectural change; revisit if the whole stack is containerized.
- **Relax `isPrivateHost` to accept an `internal: true` Docker bridge subnet (RFC1918)** and put the MCP on that network. Simplest Compose, but it is a material change to the private-network security policy (the codebase deliberately rejects RFC1918) and would need explicit owner approval. Rejected unless the owner decides to change the policy.
- **Host networking (`network_mode: host`) for OpenClaw.** Lets the container reach `127.0.0.1:4010` directly, but removes the isolation ADR 0012 requires and is blocked by the compliance gate. Rejected.
- **Publish the MCP on the host bridge/`host.docker.internal` IP.** That IP is neither loopback nor Tailscale, so `isPrivateHost` rejects the bind. Rejected.

## Consequences

- A reviewable, digest-pinned, hardened deployment that honors every hard constraint, with the single live-verification item (container→tailnet routing) called out rather than hidden.
- The reach-path is parameterized (`${AETHERION_MCP_URL}`), so switching to a containerized-stack design later is a config change, not a rewrite.
- Provider configuration and the real Telegram pairing remain the gated, owner-driven steps; Prompt 5 is not complete until a real Telegram→agent→Telegram flow runs.

## Reach-path conditions (owner-approved 2027-01-02)

The Tailscale reach-path (§3) is approved with these conditions, recorded here and in [`infra/openclaw/README.md`](../../infra/openclaw/README.md):

- Bind the brain MCP to the host's **specific Tailscale IP**, not `0.0.0.0` and not a LAN/public IP; `isPrivateHost` enforces this (verified: a `0.0.0.0` or RFC1918 bind is refused at startup).
- Bearer authentication stays **mandatory** (verified live: no/wrong token → `401`; valid token → `200`).
- Restrict access by **Tailscale ACL** (only the OpenClaw device/tag, not all tailnet devices) and **host firewall** (`:4010` only on `tailscale0` + the OpenClaw container's bridge subnet; denied on public/LAN interfaces).
- Never expose the MCP to the public internet; the endpoint stays env-configured (`AETHERION_MCP_HTTP_HOST`, `AETHERION_MCP_URL`), never hardcoded.
- No existing security policy is weakened: `isPrivateHost` is unchanged.

Security hardening applied to the compose from the independent review: `cap_drop: [ALL]` on both services (they listen on `18789`, so no `NET_BIND_SERVICE` add-back is needed) with `no-new-privileges`. Recommended before go-live (not baked in, to avoid breaking the not-yet-runnable image): `read_only: true` + `tmpfs: [/tmp]` and `pids_limit`/`mem_limit`.

## Evidence still needed

- **Tailscale is not installed on this host yet** (no CLI, no `tailscale0`, no `100.64/10` address; STATUS "Blocked on owner"). Installing the package and joining the tailnet (a personal-account step) is owner-gated. Until then the live container→MCP check cannot run; the config is ready.
- Live verification once Tailscale is up: container can reach `http://<host-tailnet-ip>:4010/mcp` with the bearer, and unauthorized requests are refused from the container.
- OpenClaw's local-provider config at `2026.12.27`; the exact `openclaw mcp add`/`channels add` behaviour at that version.
- The brain MCP bearer token provisioned and matched on both sides, outside Git.
