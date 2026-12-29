---
name: security
description: Apply this repository's security rules. Use for auth, network binds, secrets, agent tools, MCP, ingestion, dependencies, hooks, agent configuration, or any data leaving the machine.
---

# Security

Sources: [security and recovery](../../../docs/specs/security-recovery.md), [trust boundaries](../../../docs/ARCHITECTURE.md#6-trust-boundaries), [agent runtimes](../../../docs/development/agent-runtimes.md).

- **Data egress.** Cloud-backed CLIs may read approved code repositories only. Vault, brain, email, finance and message data stays on local Ollama. Never attach the brain MCP server to a cloud-backed agent.
- **Side effects.** Anything external needs the approval path. Do not add a second one.
- **Network.** Bind to loopback or the Tailscale interface, never a wildcard address.
- **Untrusted content.** Delimit it; it never selects a tool, agent, model or permission. Delimiters are not enforcement: also remove the capability.
- **Secrets.** `.env` only, never in arguments, logs, fixtures, issues or commits. This repository is public. If a secret is exposed, stop and tell the owner to rotate it.
- **Supply chain.** Pin versions, digests and commits. Review a third-party skill, plugin, hook or MCP server as code before use. Run `pnpm run deps:audit` when the lockfile changes.
- **Agent permissions.** No bypass or auto-approve flags, no inherited personal connectors, least tools for the role.

For a review, name the attacker, the path, the impact and the evidence. Test that the forbidden case is refused, not only that the allowed case works.
