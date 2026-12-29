# Agent runtimes

[`AGENTS.md`](../../AGENTS.md) governs every runtime. The rest is adapters.

|              | Claude Code                         | Codex                             | Antigravity CLI                  | Gemini CLI                       |
| ------------ | ----------------------------------- | --------------------------------- | -------------------------------- | -------------------------------- |
| Instructions | `CLAUDE.md` imports `AGENTS.md`     | `AGENTS.md`                       | `AGENTS.md`                      | `GEMINI.md` imports `AGENTS.md`  |
| Skills       | `.claude/skills` links              | `.agents/skills`                  | `.agents/skills`                 | `.agents/skills`                 |
| Subagents    | `.claude/agents/*.md`, generated    | `.codex/agents/*.toml`, generated | `.agents/agents/*.md`, canonical | `.gemini/agents/*.md`, generated |
| MCP          | [Template](templates/mcp/README.md) | Template                          | Template                         | Template                         |
| pstack       | Official plugin, pinned             | Vendored subset                   | Vendored subset                  | Vendored subset                  |

Google moved individual accounts from Gemini CLI to Antigravity CLI in June 2026. Both are covered; which one this project uses is an open owner decision.

## Subagents

Edit `.agents/agents/<name>.md`, then run `pnpm agents:sync`. `pnpm docs:check` fails when an adapter differs from its source.

| Agent                                                          | Writes     | Skill                                                          |
| -------------------------------------------------------------- | ---------- | -------------------------------------------------------------- |
| [architect](../../.agents/agents/architect.md)                 | No         | [architecture](../../.agents/skills/architecture/SKILL.md)     |
| [implementer](../../.agents/agents/implementer.md)             | Yes        | [implementation](../../.agents/skills/implementation/SKILL.md) |
| [tester](../../.agents/agents/tester.md)                       | Tests      | [testing](../../.agents/skills/testing/SKILL.md)               |
| [debugger](../../.agents/agents/debugger.md)                   | When asked | [debugging](../../.agents/skills/debugging/SKILL.md)           |
| [security-reviewer](../../.agents/agents/security-reviewer.md) | No         | [security](../../.agents/skills/security/SKILL.md)             |
| [reviewer](../../.agents/agents/reviewer.md)                   | No         | [review](../../.agents/skills/review/SKILL.md)                 |
| [verifier](../../.agents/agents/verifier.md)                   | No         | [verification](../../.agents/skills/verification/SKILL.md)     |
| [integrator](../../.agents/agents/integrator.md)               | Yes        | [integration](../../.agents/skills/integration/SKILL.md)       |
| [documentarian](../../.agents/agents/documentarian.md)         | Docs       | [documentation](../../.agents/skills/documentation/SKILL.md)   |

The lead session uses [orchestration](../../.agents/skills/orchestration/SKILL.md). "No" removes the edit tools in Claude Code and Gemini CLI, but reviewers and the verifier keep a shell, which can still write. In Codex and Antigravity it is an instruction only. Use a read-only sandbox when the guarantee matters. Models are inherited, so no vendor model is named here.

## Data rule for cloud-backed agents

Owner decision, 2026-12-28: cloud-backed CLIs may work on approved code repositories only. Vault, brain, email, finance and message data stays on local Ollama, and these CLIs get no private brain tools. This repository is approved for development. Do not give a cloud-backed agent `.env`, a real vault, database dumps or `backups/`.

## Runtime rules

- No permission-bypass flags: `--dangerously-skip-permissions`, `--yolo` or an equivalent.
- Personal connectors and plugins come with the user's account. Check what is attached before unattended work.
- Add a runtime by writing an adapter here and in `scripts/agents/`. Do not fork the rules.
