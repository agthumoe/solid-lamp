# Project skills and reference provenance

Tracking: [#1](https://github.com/agthumoe/solid-lamp/issues/1). Installed project-wide under `.agents/skills`; agents that do not auto-discover this path can read the canonical files directly. Restart and check native discovery after changes; the three SKILL.md files were read during installation and applied to this handbook's design.

| Skill                            | Upstream/path                                                                                                | Pinned commit                              | License                         | Apply for                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------ | ------------------------------- | --------------------------------------------------- |
| vercel-react-best-practices      | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills), `skills/react-best-practices`       | `063bee94c3f4df8453406c830b0a7df0f2860278` | MIT declared in SKILL metadata  | React/Next performance and fetching review          |
| vercel-composition-patterns      | same repo, `skills/composition-patterns`                                                                     | `063bee94c3f4df8453406c830b0a7df0f2860278` | MIT declared in SKILL metadata  | Small components, explicit variants and composition |
| supabase-postgres-best-practices | [supabase/agent-skills](https://github.com/supabase/agent-skills), `skills/supabase-postgres-best-practices` | `c9be0e931b7930f7d02126d04774d904c381e7d7` | MIT; upstream LICENSE preserved | Schema/migrations, queries, locks and indexes       |

Use progressive disclosure: read SKILL.md, then only relevant rule/reference files. Do not load thousands of lines of compiled rules for a small task. Vendored nested AGENTS files apply to their skill directories, not as replacement repository policy. No skill scripts are executed as part of runtime/CI; these installations are reference Markdown/metadata only.

Project overrides: TanStack Query is the server-state choice even where a skill recommends SWR. No Vercel deployment/analytics, hosted Supabase service, cloud model API or telemetry is authorized by installing a skill. React 19-specific guidance applies only after the chosen frontend version supports it. Context/compound components do not justify unnecessary abstraction; manual memoization requires evidence. Database examples need transaction/lock review and the runtime approval policy. AGENTS, issue scope and project ADRs govern conflicts.

Updates need a GitHub task, new immutable upstream commit, diff/license review, regenerated integrity manifest, relevant handbook/test review, and a commit. Never auto-update skills from moving main branches. Preserve upstream files; local policy belongs here or AGENTS. Provenance/file hashes are tracked in `skills-lock.json`; legal attribution is in THIRD_PARTY_NOTICES.md. Review the fetched content as untrusted guidance before using it.

## First-party skills

Eleven skills are written for this repository: architecture, implementation, testing, debugging, security, review, verification, orchestration, integration, no-comments and documentation. They are listed under `firstParty` in `skills-lock.json` and are not hashed, because Git history is their provenance. `pnpm docs:check` rejects any directory in `.agents/skills` that is in neither list, and checks their frontmatter and links.

## pstack

[pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan, MIT. Upstream officially supports Cursor and Claude Code.

- **Claude Code:** `.claude/settings.json` enables the official `pstack@cursor-plugins` plugin with the marketplace pinned to the commit in `skills-lock.json`. Confirm installation in the client. Pinning by commit needs Claude Code 2.1.324 or later. At the pinned commit the package has no hooks or MCP servers.
- **Codex, Antigravity and Gemini CLI:** eight self-contained skills are vendored unmodified with their license: `tdd`, `why`, and the principles for proving work, root causes, verifiable units, boundaries, subtraction and behavior tests. The lead uses native delegation.

Audit reference [upstream af458a9](https://github.com/cursor/plugins/tree/af458a9b16b38f5777f6961c27cd628910380dfa/pstack). Keep the existing MIT license and pin in the lock. The repository's orchestration skill covers poteto-mode, how, arena, swarm, interrogate, correct and reflect. Architecture and review cover trade-offs and blast radius. The scoped no-comments review replaces comment-sicko. Apply unslop and no-prose by trimming handoffs and turning repeated rules into tests. No external setup or model assignment is needed.

Project settings request the plugin. Each clone still needs an installed copy or a one-session load. After reviewing and trusting the pinned marketplace, use `claude plugin install pstack@cursor-plugins --scope project` if installation is authorized. This uses the local plugin cache. For [session-only use](https://code.claude.com/docs/en/discover-plugins), point `claude --plugin-dir` at `harness/pstack/claude-code` in the verified upstream checkout at `3f7f415a493a0d5d42c8a178469f0146e8e7f6a1`. Check the manifest with `claude plugin validate <directory>`. The eight matching skills disable automatic model invocation. Use explicit commands such as `/pstack:tdd`. Without the plugin the native project roles and local orchestration still work. Read the pinned Markdown directly for optional guidance.

Project overrides: no playbook may push, merge, babysit a PR or run unattended without the owner's authorization. Do not run `setup-pstack` for this project, since it assigns cloud models in user-level files. Where `tdd` allows leaving out a regression test, the [testing standard](testing.md) still applies. Update the plugin commit and the vendored files together.

## Inspiration and technical sources

- [Bulletproof React](https://github.com/alan2207/bulletproof-react): feature modules, colocation and state ownership; use principles rather than copying its application stack.
- [Fastify](https://github.com/fastify/fastify): encapsulated plugins, request/response schemas and thin transport boundaries.
- [LangGraph.js](https://github.com/langchain-ai/langgraphjs): explicit durable graph/checkpoint/approval structure; Aetherion uses local tracing and Ollama.
- [Drizzle migration docs](https://orm.drizzle.team/docs/migrations): typed query/schema tooling with deliberate reviewed SQL.
- [Zustand](https://github.com/pmndrs/zustand) and [TanStack Query](https://github.com/TanStack/query): narrow client selectors versus remote cache ownership.
- [React](https://react.dev/learn/you-might-not-need-an-effect): derive values during render and reserve Effects for external synchronization.
- [Twelve-Factor App](https://12factor.net/): reproducible configuration, processes and operations adapted to persistent local backing resources.

No source application code was copied. Skill files were vendored with pinned revisions/attribution; handbook examples are project-authored patterns. These sources are inspiration and reference, not wholesale architectural dependencies.
