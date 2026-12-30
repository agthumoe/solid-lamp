# Spec: Paperclip control plane

Status: draft ([#144](https://github.com/agthumoe/solid-lamp/issues/144)). Decision record: [ADR 0010](../adr/0010-paperclip-control-plane.md) (proposed). Checked against Paperclip `2026.1221.0`.

## Outcome

Paperclip owns the organization: agents, reporting lines, tasks, assignments, dependencies, reviews, approvals, runs and spend. Aetherion supplies the definitions and the local worker. This repository has no task table, queue or schedule for organizational work.

## Parts

| Part                                    | Role                                                                             |
| --------------------------------------- | -------------------------------------------------------------------------------- |
| `config/organization/organization.yaml` | Canonical companies, agents, reporting lines, runtimes, stages                   |
| `scripts/paperclip/`                    | Validates the file, renders Paperclip's package format, applies it               |
| `apps/paperclip-worker`                 | One process per wake: takes one task, runs it on local models, reports and exits |

Paperclip reads native role instructions from `.agents/agents/` when the names match. The four planned assignments for testing, debugging, integration and documentation refer directly to shared skills in the organization file. This preserves the existing Paperclip identities after native role consolidation. The personal agents come from `BUILD_PROMPT.md` section 9. Agents marked `source: proposed` are not in an owner document and need checking against the 2.0 master plan, which is not in the repository.

## Two companies

Paperclip agents can read every task in their own company and none in another. So data is separated by company:

| Company            | Runtimes                          | Data classes                    |
| ------------------ | --------------------------------- | ------------------------------- |
| Aetherion          | Local, Claude Code, Codex, Gemini | `public`, `approved-code`       |
| Aetherion Personal | Local only                        | `public`, `internal`, `private` |

Validation refuses a cloud runtime in a company that holds `internal` or `private` data. The local worker also refuses a task whose class its company does not hold; an unlabelled task counts as `private`. The worker cannot judge content: whoever creates a task in Aetherion must keep personal data out of it.

## Task contract

A local task carries one `aetherion-task@1` block: `type`, `dataClass`, `acceptance`, optional `labels`, `timeoutMs`, `maxTokens`. The result is a comment with an `aetherion-result@1` block. Both schemas are registered in Paperclip from `apps/paperclip-worker/src/task-contract.ts`. Everything else uses Paperclip's own fields: `parentId` for delegation, `blockedByIssueIds` for dependencies, `executionPolicy.stages` for review and approval.

The worker runs tasks through `packages/execution` with only local runtimes registered, so `apps/inference` and its `LlmGate` remain the only path to the GPU. When local models cannot do the task, it becomes `blocked` with a reason. It is never sent to a cloud model.

## Limits

- **No paid use.** Each company has Paperclip's `subscription_only` policy, which refuses API keys and Google's paid credits (on by default for Google sign-in). Budgets are one cent, so any metered charge stops work. Provider key variables are blanked.
- **Budgets do not limit subscription use**, which Paperclip records as $0. Turn limits, timeouts, one run at a time and paused agents do.
- Paperclip marks every `process` run "unpriced". That is allowed for local agents and the company, and blocks a cloud agent.
- **Progressive activation.** Every import pauses all agents. Timers are off; agents wake on assignment. Resume an agent in Paperclip when it is needed. `stage: pilot` marks those meant to be first.
- Agents cannot create agents. Only a signed-in person can approve.
- **Agents cannot change each other.** Paperclip's defaults let every agent resume the others and rewrite their settings, including the sandbox. `pnpm paperclip:apply` removes every grant except `agents:read`, `tasks:assign` and `tasks:assign_scope`, and fails if one remains. An agent can still change itself (see Open).
- **Confinement.** Claude Code and Codex run in Bubblewrap with a separate clone and a network allowlist. Paperclip's own runner rejects those settings, so both use `runner: legacy`. `access: read-only` removes the edit tools, but Bash can still write inside the clone.
- **Codex sign-in.** The agents share their own login in `~/.local/share/aetherion/codex-agents` (owner decision, 2026-12-30), never `~/.codex`. Only its `auth.json` is visible in their sandbox, read-only: an agent can read that login but not change it. The sign-in server is not on the allowlist, because a run that renewed the login could not save the new one. Renewal must happen outside the sandbox.
- **Codex commands and the proxy.** Codex passes only the variables named in its settings to its commands, so the proxy that leads to Paperclip is set there. Codex's own second sandbox cannot start inside Paperclip's; its commands then run in Paperclip's sandbox alone.
- **Gemini is not confined this way.** It runs through Antigravity on Paperclip's runner, with `approve-paperclip` instead of the default `approve-all`. Review its sandbox before resuming it.

## Setup

Paperclip runs outside this repository, on loopback, in `authenticated` mode. In `local_trusted` mode any local request without a token acts as the owner, so an agent could approve its own work.

1. Start Paperclip. Run `paperclipai auth bootstrap-ceo`, open the link and create the owner account. Then set `auth.disableSignUp` to true.
2. Run `paperclipai auth login --no-browser` and approve it in the browser.
3. Put `AETHERION_INFERENCE_SECRET` (the same value as in `.env`) alone in `~/.config/aetherion/inference.env`, mode 600. Paperclip never stores it.
4. Clone the repository to `~/.local/share/aetherion/workspaces/solid-lamp`, install dependencies, and disable its push URL.
5. For the Codex agents, create `~/.local/share/aetherion/codex-agents` (mode 700) with a `config.toml` that sets `cli_auth_credentials_store = "file"` and `forced_login_method = "chatgpt"`. Then run `CODEX_HOME=~/.local/share/aetherion/codex-agents codex login`.
6. Run `pnpm paperclip:apply`. `--dry-run` prints the package. Repeat it after a change to the organization, Node or Codex; it pauses all agents again.

## Verified 2026-12-29

On a throwaway instance with synthetic tasks:

| Check                                                                       | Result                                                                                                                                          |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Import twice                                                                | 13 and 7 agents, no duplicates, all paused                                                                                                      |
| Local tasks in both companies                                               | Done, with structured results                                                                                                                   |
| Dependent local task                                                        | Finished after its blocker                                                                                                                      |
| Unlabelled task in Aetherion                                                | Refused as `private`                                                                                                                            |
| Cancel a running local task                                                 | Worker stopped in 0.5 s; inference recorded `CANCELLED`                                                                                         |
| Claude Code task                                                            | Done; personal connectors not visible to the agent                                                                                              |
| Claude sandbox                                                              | Home folders and keys hidden; internet, Ollama and inference refused                                                                            |
| Engineering workflow: manager → implementer → review → manager (all Claude) | Done after one manual comment (see below); the diff and its tests were checked independently                                                    |
| Spend                                                                       | $0; Claude recorded as `subscription_included`                                                                                                  |
| Codex task (2026-12-30)                                                     | Done, and marked done by the agent; home folders, Ollama and the internet refused                                                               |
| Owner approval step (2026-12-30)                                            | Finished work waits; the worker cannot approve or remove the step; requested changes go back and return; the owner completes it                 |
| Approval requests (2026-12-30)                                              | Agents can ask; only the owner can approve or reject                                                                                            |
| Agent rights (2026-12-30)                                                   | None of the 13 agents can hire, raise a budget, or resume or edit another agent                                                                 |
| Budget stop (2026-12-30)                                                    | $0 subscription use continues; one synthetic metered cent pauses the agent and its company; resuming does not bypass it; raising the limit does |
| Same workflow with Codex as the reviewer (2026-12-30)                       | Done after one manual comment; Codex reran the tests and approved; the diff and tests were checked independently                                |
| Stricter `low_trust_review` preset (2026-12-30)                             | Blocks an agent's self-edits, but needs a sandbox driver this host lacks, so the agent cannot run; see Open                                     |
| Gemini task                                                                 | **Not run:** needs a Google sign-in                                                                                                             |

## Open

- **A resumed agent can still change how a run executes; the grant fix is necessary but not sufficient.** Evaluated live on 2026-12-30 on the throwaway instance:
  - Paperclip's `low_trust_review` preset does refuse an agent's edits to its own configuration and instructions. But a low-trust run requires an isolated `sandbox` (or Paperclip Runner `plugin`) execution driver; this host only has the `local` driver, so a low-trust agent cannot run at all here (the run fails closed). The preset is therefore not usable as-is on this machine.
  - Setting an agent's instruction bundle to `external` also blocks its self-edits of configuration and instructions, but still allows changes to its environment and `runtimeConfig`.
  - Neither mode closes a separate path: a resumed agent can create a task whose per-task adapter override changes the command and sandbox settings used for that run. Removing `tasks:assign` did not stop it. For a `process` (local) agent, which has no sandbox, this means a chosen host command runs. The confined `claude`/`codex` case was not confirmed (the probe run was cancelled on pause).
  - **Operation:** keep the whole organization paused; resume an agent only for supervised, deliberate work and pause it again after. A durable fix needs an isolated sandbox driver plus a Paperclip-side block on execution-changing task overrides — raise it upstream before relying on unattended agents. Applying the package again restores the definitions and removes extra grants.
- **Local agents do not read comments.** After "request changes" the worker runs the same task again without the feedback. Put the correction in the task description.
- **Renewing the Codex agents' login** outside the sandbox has not been tried. If their runs start failing on sign-in, run the login command from Setup again.
- **Review hand-off.** When an author moves a task to review, Paperclip can drop the reviewer's wake-up because the author's run is still closing. A comment on the task wakes the reviewer. Seen in both attempts (2026-12-29 and 2026-12-30), so expect to add that comment.
- `git commit` by an agent is not set up; changes stay uncommitted in the clone.
