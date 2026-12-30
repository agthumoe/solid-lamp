# Independent governance evaluation · #141

2026-12-30, base `7584cfd`, with uncommitted validation changes. Node 24.22.1, pnpm 11.17.0. No application changes.

## Reproduce

Run `pnpm agents:sync`, `pnpm docs:check`, `node --test scripts/agents/*.test.ts` and `pnpm verify`. The explicit test glob includes [five optional fixtures](../../scripts/agents/evaluation.test.ts). They replay captured functions, adversarial inputs and simultaneous file writes in two worktrees of a temporary local clone. No model calls, commits or edits to the source checkout. The regular gate tests configuration separately. Neither suite proves automatic routing.

For a live repeat, give fresh sessions the contracts below without answers, ask for inline Node checks and source in the reply only. Keep developer prompts equivalent. Give an independent reviewer the proposed function and contract, withholding prior findings. Time each route from dispatch through last response, run the same fixture assertions on both returned functions and record failures, skips and provider. Use the orchestration skill to choose stages. This run used manual native Codex dispatch with separate contexts. Role names below are session labels. No external paid model was requested.

## Live decisions and results

| Scenario                        | Execution and evidence                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Simple                          | Lead alone reproduced zero turning into five with `n                                                                                                                                                                                                                                                                                                                                                                |     | 5`. Replacing it with `n ?? 5` passed explicit zero and omitted input. |
| Moderate                        | `solo` and `adaptive` (implementer) returned identical Set loops for first unique strings in input order, capped at a nonnegative integer. Five replay cases passed including empty and prototype names. `critic` (reviewer) found no fault in the loop. These calls overlapped and were not individually timed.                                                                                                    |
| Seed and convergence            | `critic` independently rejected slicing before deduplication on a,a,b with limit 2. The lead supplied two intentionally faulty corrections. Round one lost zero via a truthy fallback. Round two dropped empty IDs via Boolean filtering. The reviewer rejected the alternative and the lead stopped after two rounds. No automatic counter exists.                                                                 |
| Complex and critical            | `boundary` (architect) proposed one shared strict schema and trusted caller context for API and worker. `grant` (implementer) returned the predicate in the fixture. `critic` and `grantcritic` (security reviewer) rejected inclusive expiry. The lead verified expiry 9, 10 and 11 against time 10. Authentication, issuance, durable replay protection and owner approval remain external. No authority granted. |
| Conflicting findings            | The architect recommended role-level Codex sandbox settings. Independent reviewer `audit` rejected this because the [parent settings prevail](https://developers.openai.com/codex/subagents/). The lead checked the documentation and retained parent isolation.                                                                                                                                                    |
| Missing capability and comments | The running parent rejected native `comment-reviewer` as unknown. Fresh reviewer `commentfallback` explicitly read its canonical role and no-comments skill, flagged an untracked TODO and redundant increment explanation, and preserved SPDX. No paid fallback. An unavailable independent reviewer blocks required review.                                                                                       |
| Real repository review          | `grantcritic` traced unsafe lock paths and redirected output writes. `audit` identified redirected skill sources and malformed suffixes. Negative tests now reject these before synchronization.                                                                                                                                                                                                                    |

A separate timed pair trimmed only outer ASCII spaces and tabs while preserving final line breaks. Both returned the identical expression in the fixture. Both passed eight replay inputs. `time_single` took 19 s (07:28:51–07:29:10 UTC). `time_adaptive` took 19 s plus 18 s for `time_review` (ending 07:29:47 UTC). The reviewer reported nine checks and no defect. Wall times include dispatch and response overhead. No token counts were exposed. One pair cannot estimate general speed or reliability. Keep reversible tasks with decisive checks local. Spend review effort on uncertain edge cases, authority and shared contracts. The seed shows detection capability, with no demonstrated gain on either unseeded pair.

## Skill compatibility

Codex 0.180.0 app-server skills/list returned 22 names without errors. Delegated verifier `matrix` saw the same catalog and read every file's frontmatter. Claude Code 2.1.358 /context listed six roles and 14 skills. /orchestration completed in the command picker without submission. The eight vendored pstack skills are intentionally excluded from Claude links. Its configured plugin was absent from the observed inventory.

Each Codex name below has the explicit form `$name`. Claude uses `/name` for linked skills. **Used** means a live delegate reported applying the skill, **readable** means only catalog and file access verified. **Linked** confirms discovery only. No end-to-end slash invocation or Claude child execution was tested. For every row Gemini was unavailable, Antigravity 1.6.4 execution was untested, and only the shared files were verified for them. Gemini role adapters are generated only. No cross-model comparison in either direction was authorized against a paid account.

| Skill                                      | Codex delegate | Claude project    |
| ------------------------------------------ | -------------- | ----------------- |
| architecture                               | Used           | Linked            |
| debugging                                  | Readable       | Linked            |
| documentation                              | Readable       | Linked            |
| implementation                             | Used           | Linked            |
| integration                                | Readable       | Linked            |
| no-comments                                | Used           | Linked            |
| orchestration                              | Used           | Linked            |
| review                                     | Used           | Linked            |
| security                                   | Used           | Linked            |
| testing                                    | Used           | Linked            |
| verification                               | Used           | Linked            |
| vercel-composition-patterns                | Readable       | Linked            |
| vercel-react-best-practices                | Readable       | Linked            |
| supabase-postgres-best-practices           | Readable       | Linked            |
| tdd                                        | Readable       | Plugin unverified |
| why                                        | Readable       | Plugin unverified |
| principle-boundary-discipline              | Readable       | Plugin unverified |
| principle-fix-root-causes                  | Readable       | Plugin unverified |
| principle-prove-it-works                   | Readable       | Plugin unverified |
| principle-sequence-verifiable-units        | Readable       | Plugin unverified |
| principle-subtract-before-you-add          | Readable       | Plugin unverified |
| principle-test-behavior-not-implementation | Readable       | Plugin unverified |

## Proposed separate issue · refresh transitive advisories

`pnpm audit --json` reported 24 findings (1 critical, 3 high, 14 moderate, 6 low). `pnpm audit --prod --json` retained 21 (1 critical, 3 high, 11 moderate, 6 low). Every affected version was already present in `git show 7a5f4ad:pnpm-lock.yaml` before #141. Compare findings[].paths and inspect consumers before changing resolutions. All candidate versions below were published according to `pnpm view`. Compatibility remains untested.

| Transitive dependency                    | Exposure in this checkout                                                                                                                                                                                                                                                          | Candidate minimum covering reported advisories |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| cross-spawn 7.0.6                        | Production MCP SDK and development ESLint. [Windows command handling](https://github.com/advisories/GHSA-w3gc-668g-rf8f) needs relevant process launches. SDK imports it in client/stdio.js. Our Linux MCP process uses server/stdio.js. Native Windows tooling deserves priority. | 7.1.1                                          |
| body-parser 2.3.0                        | Production MCP SDK through Express. [Compressed body denial of service](https://github.com/advisories/GHSA-27r3-jxmh-p828) needs HTTP body parsing. The shipped MCP entry uses stdio.                                                                                              | 2.4.0                                          |
| hono 4.13.13 and @hono/node-server 2.1.5 | Production MCP SDK HTTP adapters. Middleware, routing, socket and rendering issues have no identified stdio path.                                                                                                                                                                  | 4.13.26 and 2.1.6                              |
| fast-uri 3.1.8 and 4.2.2                 | Production Fastify schema compiler and Ajv. URI normalization issues matter for untrusted schema references. No user-selected schema identified.                                                                                                                                   | 3.1.9 and 4.2.3 respectively                   |
| semver 7.8.5 and 6.3.1                   | Fastify and development tooling use 7, Babel tooling uses 6. Expensive range parsing needs attacker-controlled ranges. No such runtime input identified.                                                                                                                           | 7.8.6 and 6.3.2 respectively                   |
| minimatch 10.2.6                         | Development ESLint glob handling. Untrusted patterns can amplify work or mismatch literals.                                                                                                                                                                                        | 11.0.8 requires major-version review           |

Refresh compatible resolutions first, coordinate upstream dependency changes for incompatible ranges, rerun both audits and the full gate, and verify MCP stdio and Windows command handling. No exploit testing or dependency changes here.

## Delivery acceptance · 2026-12-30

This follow-up used fresh Codex 0.180.0 processes with normal thread storage. The long-running parent still had its old role list. Fresh discovery listed all six roles and all 22 project skills including orchestration. With `--ephemeral`, discovery succeeded but child creation failed with “no rollout found for thread id”. A standard read-only session spawned the native comment-reviewer once. It loaded no-comments, kept the SPDX notice and flagged both an untracked TODO and an obvious restatement.

Three separate temporary Git repositories received copies of the project instructions, skills, role files and handbook. Each had one small TypeScript stub and a request limiting output to two files and using Node tests. Fresh Codex leads received ordinary feature requests without stage or role instructions. The following are live results from spawn events and child role metadata. The parent independently reran the tests.

| Request                                                        | Actual child roles                                            | Tests    |
| -------------------------------------------------------------- | ------------------------------------------------------------- | -------- |
| Preserve zero retries while defaulting to three                | None                                                          | 2 passed |
| Trim, filter, deduplicate, then limit labels                   | Implementer, reviewer, verifier                               | 4 passed |
| Replace allow-all with a shared owner, action and expiry check | Architect, implementer, reviewer, security-reviewer, verifier | 4 passed |

The final lead withheld acceptance for human approval. Issuance was assumed trusted. No production implementation was requested. All three leads ran a read-only Git status check before reading the temporary brief's prohibition on Git operations. Put essential restrictions directly in the opening request and enforce consequential boundaries through permissions. No commits or publication occurred. These samples demonstrate routing on the three tasks only.

Claude Code 2.1.358 validated the official pinned marketplace entry and loaded the plugin for one session via `--plugin-dir`. Its manifest provided all eight names omitted from the 14 project links. No persistent plugin installation, Claude inference or cross-model review was performed. See [setup](../development/skills.md#pstack).

The final branch review found one reproducible interruption defect. A fake Docker launch signaled the parent before returning its ID. The old gate exited without requesting removal. It now waits for the startup result, removes the container and exits with status 130. The regression checks the removal command. This does not cover forced kills or a daemon that never returns an ID.
