# Aetherion OS

A single-user, local-first AI operating system for a home Windows/WSL machine. Runtime inference uses local Ollama; agents share a cited brain and side effects require approval.

**Current phase:** Phase 2, the brain. Local inference, the brain API, ingestion worker and a read-only MCP server exist. Agents, approvals, the dashboard and messaging do not exist yet. Read [STATUS](docs/STATUS.md) for progress and [PLAN](docs/PLAN.md) for phase gates.

## Development

Start with [AGENTS.md](AGENTS.md), the [development handbook](docs/development/README.md) and the [contribution workflow](CONTRIBUTING.md). Create or select a [GitHub issue](https://github.com/agthumoe/solid-lamp/issues) before editing project files.

Node 24, corepack and Docker are required. The pnpm version is pinned in `package.json`.

```bash
corepack pnpm install --frozen-lockfile   # also activates the Git hooks
pnpm check                                # lint, types, unit tests, docs, policy, formatting
pnpm verify                               # the full push gate, including integration tests
```

Quality gates run locally through Husky; there is no hosted CI. See [quality gates](docs/development/quality-gates.md) and [agent runtimes](docs/development/agent-runtimes.md).

For live local benchmarks, make sure no other inference is running and use a fresh label: `pnpm bench:models --label tuned-next`. See [HARDWARE](docs/HARDWARE.md) for results and caveats.

[Requirements](docs/BUILD_PROMPT.md) · [Architecture decisions](docs/adr/0003-development-architecture.md) · [Project skills](docs/development/skills.md) · [Issues](https://github.com/agthumoe/solid-lamp/issues)
