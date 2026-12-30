import { join, resolve } from 'node:path';

import { stringify } from 'yaml';

import { instructionsFor, type OrgAgent, type OrgCompany } from './organization.ts';

/** Machine-specific values. They are supplied when applying and never committed. */
export type Host = {
  // This repository's checkout; the local worker runs from here.
  readonly repository: string;
  // Separate clone for coding agents. It holds no credentials and no private files.
  readonly workspace: string;
  readonly node: string;
  // The real Codex binary: the usual link points outside the sandbox, where it cannot start.
  readonly codex: string;
  // The agents' own Codex sign-in. Readable in their sandbox, so never the owner's ~/.codex.
  readonly codexHome: string;
  // Holds AETHERION_INFERENCE_SECRET, so the secret is never stored in Paperclip.
  readonly inferenceEnvFile: string;
};

const SUBSCRIPTION_ONLY = { ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', GEMINI_API_KEY: '' };
// Any metered charge reaches one cent and stops the company; subscription and local use is $0.
const TRIPWIRE_CENTS = 1;
// Agents may see each other and hand out tasks. Paperclip's defaults also let every agent resume
// the others and rewrite their settings, including the sandbox.
const AGENT_GRANTS = ['agents:read', 'tasks:assign', 'tasks:assign_scope'];
export const excessGrants = (granted: readonly string[]) =>
  granted.filter((permission) => !AGENT_GRANTS.includes(permission));

// Paperclip's sandbox proxy, the only way out of it. Codex passes on just the variables named in its
// settings, so without these its commands cannot reach Paperclip. The proxy applies the allowlist.
const SANDBOX_PROXY = 'http://127.0.0.1:31337';
const PROXY_ENV = {
  HTTP_PROXY: SANDBOX_PROXY,
  HTTPS_PROXY: SANDBOX_PROXY,
  http_proxy: SANDBOX_PROXY,
  https_proxy: SANDBOX_PROXY,
  NODE_USE_ENV_PROXY: '1',
};
const READ_TOOLS = ['Read', 'Glob', 'Grep', 'Bash'];

const confinement = (
  host: Host,
  allowlist: readonly string[],
  programs: readonly string[] = [],
) => ({
  engine: 'cli', // the confinement below is only available for the CLI engine
  cwd: host.workspace,
  filesystemScope: 'workspace',
  // Read-only program folders; Node is for the repository's own checks.
  filesystemExtraPaths: [host.node, ...programs].map((program) => ({
    path: resolve(program, '../..'),
    access: 'ro',
  })),
  networkScope: 'allowlist',
  networkAllowlist: allowlist,
  timeoutSec: 1_800,
  graceSec: 15,
});

export function adapterFor(
  agent: OrgAgent,
  company: OrgCompany,
  instructions: string,
  host: Host,
): { type: string; runner?: 'legacy'; config: Record<string, unknown> } {
  switch (agent.runtime) {
    case 'local':
      return {
        type: 'process',
        config: {
          command: host.node,
          args: [
            `--env-file=${host.inferenceEnvFile}`,
            `${host.repository}/apps/paperclip-worker/src/main.ts`,
          ],
          cwd: host.repository,
          timeoutSec: 660, // longer than the largest task deadline
          graceSec: 10,
          env: {
            AETHERION_AGENT_INSTRUCTIONS: instructions,
            AETHERION_DATA_CLASSES: company.data_classes.join(','),
          },
        },
      };
    case 'claude': {
      const tools = agent.access === 'write' ? [...READ_TOOLS, 'Edit', 'Write'] : READ_TOOLS;
      return {
        type: 'claude_local',
        runner: 'legacy', // Paperclip's own runner rejects the confinement settings
        config: {
          ...confinement(host, ['api.anthropic.com']),
          model: 'claude-sonnet-5-6',
          maxTurnsPerRun: 60,
          dangerouslySkipPermissions: false,
          // Personal settings, plugins and account connectors stay out of agent runs.
          extraArgs: [
            ...['--setting-sources', 'project', '--strict-mcp-config'],
            ...['--tools', tools.join(','), '--allowedTools', tools.join(',')],
          ],
          env: { ...SUBSCRIPTION_ONLY, ENABLE_CLAUDEAI_MCP_SERVERS: 'false' },
        },
      };
    }
    case 'codex': {
      const limits = confinement(host, ['chatgpt.com'], [host.codex]);
      return {
        type: 'codex_local',
        runner: 'legacy', // as above
        config: {
          ...limits,
          // Paperclip gives each run its own Codex folder that only links to this sign-in. Renewing
          // replaces the login, and a run could not save the new one, so the sign-in server is
          // not on the allowlist: renewal happens outside the sandbox.
          filesystemExtraPaths: [
            ...limits.filesystemExtraPaths,
            { path: join(host.codexHome, 'auth.json'), access: 'ro' },
          ],
          command: host.codex,
          dangerouslyBypassApprovalsAndSandbox: false,
          env: { ...SUBSCRIPTION_ONLY, ...PROXY_ENV, CODEX_HOME: host.codexHome },
        },
      };
    }
    case 'gemini':
      return {
        type: 'paperclip_runner',
        config: {
          provider: 'acpx',
          acpxAgent: 'antigravity',
          acpxPermissionMode: 'approve-paperclip', // the default approves everything
          model: 'gemini-3.8-flash-high',
          cwd: host.workspace,
        },
      };
  }
}

// Paperclip's importer has its own small YAML parser: no aliases, folded text or single quotes.
const simpleYaml = (value: unknown) =>
  stringify(value, {
    aliasDuplicateObjects: false,
    defaultKeyType: 'PLAIN',
    defaultStringType: 'QUOTE_DOUBLE',
    doubleQuotedAsJSON: true,
    lineWidth: 0,
  });

const markdown = (meta: Record<string, unknown>, body: string) =>
  `---\n${simpleYaml(meta)}---\n\n${body.trimEnd()}\n`;

/** One Agent Companies package per company, as path → content. */
export function renderCompany(
  root: string,
  company: OrgCompany,
  host: Host,
): Record<string, string> {
  const files: Record<string, string> = {
    'COMPANY.md': markdown(
      {
        schema: 'agentcompanies/v1',
        name: company.name,
        slug: company.slug,
        description: company.description,
      },
      company.description,
    ),
  };
  const extension: Record<string, unknown> = {};
  for (const agent of company.agents) {
    const instructions = instructionsFor(root, agent);
    files[`agents/${agent.slug}/AGENTS.md`] = markdown(
      { name: agent.name, slug: agent.slug, title: agent.name, reportsTo: agent.reports_to },
      instructions,
    );
    extension[agent.slug] = {
      role: agent.paperclip_role,
      capabilities: `${agent.department}; ${agent.runtime}; ${agent.access ?? 'text only'}`,
      adapter: adapterFor(agent, company, instructions, host),
      // Agents wake on assignment only. Paperclip's importer also turns timers off.
      runtime: { heartbeat: { enabled: false, wakeOnAssignment: true, maxConcurrentRuns: 1 } },
      permissions: { canCreateAgents: false },
      budgetMonthlyCents: TRIPWIRE_CENTS,
      metadata: { department: agent.department, stage: agent.stage, source: agent.source },
    };
  }
  files['.paperclip.yaml'] = simpleYaml({ schema: 'paperclip/v1', agents: extension });
  return files;
}
