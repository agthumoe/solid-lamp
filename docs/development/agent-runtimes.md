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

| Agent                                                          | Writes | Skill                                                          |
| -------------------------------------------------------------- | ------ | -------------------------------------------------------------- |
| [architect](../../.agents/agents/architect.md)                 | No     | [architecture](../../.agents/skills/architecture/SKILL.md)     |
| [implementer](../../.agents/agents/implementer.md)             | Yes    | [implementation](../../.agents/skills/implementation/SKILL.md) |
| [security-reviewer](../../.agents/agents/security-reviewer.md) | No     | [security](../../.agents/skills/security/SKILL.md)             |
| [reviewer](../../.agents/agents/reviewer.md)                   | No     | [review](../../.agents/skills/review/SKILL.md)                 |
| [verifier](../../.agents/agents/verifier.md)                   | No     | [verification](../../.agents/skills/verification/SKILL.md)     |
| [comment-reviewer](../../.agents/agents/comment-reviewer.md)   | No     | [no-comments](../../.agents/skills/no-comments/SKILL.md)       |

## Daily use

Use Node 24 with Corepack, a trusted checkout with symlinks, and `pnpm install --frozen-lockfile`. Check `git config core.hooksPath` for `.husky/_` and run `pnpm docs:check`. Restart the CLI after adapter edits. On Codex 0.180.0 use a standard session for delegation. Ephemeral sessions can list roles but lack the thread record needed to spawn children.

Give the lead an issue, outcome and constraints. [Orchestration](../../.agents/skills/orchestration/SKILL.md) selects the route. A typo stays local. A shared contract change requires design and independent review. The lead handles integration. The developer uses debugging, testing and documentation skills as needed. For each role list required paths as `.agents/skills/<directory>/SKILL.md` in its body. Claude preloads them, other agents read them on demand. Ask delegates for loaded skills and evidence.

- [Codex](https://developers.openai.com/codex/subagents/) uses native spawn and messaging with [repository skills](https://developers.openai.com/codex/skills/). Use `$orchestration` to select explicitly. Role TOML inherits parent sandbox and approvals. Run a separate read-only session for enforced isolation.
- [Claude Code](https://code.claude.com/docs/en/sub-agents) uses Agent and [project skills](https://code.claude.com/docs/en/skills) such as `/orchestration`. Confirm with `/context` and `/skills`. The official plugin is optional at execution time. The local route works without it.
- [Gemini](https://geminicli.com/docs/core/subagents/) uses named agent tools and [workspace skills](https://geminicli.com/docs/cli/skills/). Verify availability before delegating. Claude and Gemini adapters allow only read/search tools for the architect, reviewer, security-reviewer and comment-reviewer. The verifier retains a write-capable shell. The implementer inherits session tools. Antigravity restrictions are instructional.

Use inherited models unless the owner selects an available capability. In Codex choose `-m` and `-c model_reasoning_effort=high` for difficult design or debugging. In Claude use `--model` and `--effort high`. Use a coding model for implementation, a fast model for mechanical work and a separate authorized model for consequential criticism when available. Use Gemini's model selector where supported. Never assume a paid fallback. Without a provider use local checks, approved local Ollama for low-risk classification and human review where independence is needed.

## Isolated review

Use a fresh, tool-restricted session with an approved diff and caller context. Supply untracked files explicitly. Disable personal connectors. Check the actual tool list before handing over data. If a role is missing, restart and verify discovery or use the [fallback](../../.agents/skills/orchestration/SKILL.md). A worktree separates edits but cannot prevent a shell from reaching other directories.

For command evidence use an isolated verifier. On Linux with Bubblewrap and user namespaces, the lead can test the boundary with this probe. It exposes only system tools and the selected source directory, drops network access and gives temporary writes their own filesystem. Require a read-only filesystem error for the probe and successful scratch write. For untrusted code use a disposable offline sandbox with a sanitized fixture, no credentials and no writable host mounts. If isolation fails, provide static evidence and report unverified execution.

```sh
bwrap --unshare-all --ro-bind /usr /usr --symlink usr/lib /lib --symlink usr/lib64 /lib64 \
  --ro-bind "$PWD/scripts/agents" /review --tmpfs /tmp -- /usr/bin/sh -c \
  'test -r /review/adapters.ts && ! touch /review/.probe && touch /tmp/ok'
```

[Independent evaluation](../reviews/governance-7584cfd.md) records per-platform evidence and limitations. Adapter preflight assumes a trusted, quiescent checkout. It detects existing path redirection and cannot protect against concurrent filesystem swaps.

## Data rule for cloud-backed agents

Owner decision, 2026-12-28: cloud-backed CLIs may work on approved code repositories only. Vault, brain, email, finance and message data stays on local Ollama, and these CLIs get no private brain tools. This repository is approved for development. Do not give a cloud-backed agent `.env`, a real vault, database dumps or `backups/`.

## Runtime rules

- No permission-bypass flags: `--dangerously-skip-permissions`, `--yolo` or an equivalent.
- Personal connectors and plugins come with the user's account. Check what is attached before unattended work.
- Add a runtime by writing an adapter here and in `scripts/agents/`. Do not fork the rules.
