// Applies config/organization to a running Paperclip: `pnpm paperclip:apply [--dry-run]`.
// Needs `paperclipai auth login` first, approved by the owner in the browser. Agents arrive
// paused; resuming one is a separate owner action in Paperclip. Running it again updates
// definitions and pauses the agents again. It never touches tasks, runs or spend.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { companySchemas } from '@aetherion/paperclip-worker/task-contract';
import { isPrivateHttpUrl } from '@aetherion/shared';
import { z } from 'zod';

import { instructionsFor, loadOrganization } from './organization.ts';
import { excessGrants, renderCompany, type Host } from './render.ts';

const root = resolve(import.meta.dirname, '../..');
const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean', default: false } } });
const data = join(homedir(), '.local/share/aetherion');
const host: Host = {
  repository: process.env.AETHERION_REPOSITORY ?? root,
  workspace: process.env.AETHERION_AGENT_WORKSPACE ?? join(data, 'workspaces/solid-lamp'),
  node: process.execPath,
  // Resolved now, so apply again after a Codex update.
  codex: realpathSync(process.env.AETHERION_CODEX ?? join(homedir(), '.local/bin/codex')),
  codexHome: process.env.AETHERION_CODEX_HOME ?? join(data, 'codex-agents'),
  inferenceEnvFile:
    process.env.AETHERION_INFERENCE_ENV_FILE ?? join(homedir(), '.config/aetherion/inference.env'),
};
const companies = loadOrganization(root);
const packages = companies.map((company) => ({
  company,
  files: renderCompany(root, company, host),
}));

if (values['dry-run']) {
  for (const { company, files } of packages)
    console.log(`${company.name}\n${files['.paperclip.yaml'] ?? ''}`);
  process.exit(0);
}
for (const path of [host.workspace, host.inferenceEnvFile])
  if (!existsSync(path)) throw new Error(`missing on this host: ${path}`);
const ownerCodexHome = process.env.CODEX_HOME ?? join(homedir(), '.codex');
if (resolve(host.codexHome) === resolve(ownerCodexHome))
  throw new Error('AETHERION_CODEX_HOME must not be your own Codex folder');
if (!existsSync(join(host.codexHome, 'auth.json')))
  console.log(`Codex agents cannot run yet: no sign-in in ${host.codexHome}`);

// The same address the Paperclip CLI stores its sign-in under.
const base = process.env.PAPERCLIP_API_URL ?? 'http://localhost:3100';
if (!isPrivateHttpUrl(base)) throw new Error('PAPERCLIP_API_URL must be loopback or Tailscale');
const store = z
  .object({ credentials: z.record(z.string(), z.object({ token: z.string().min(1) })) })
  .safeParse(
    JSON.parse(
      readFileSync(
        process.env.PAPERCLIP_AUTH_STORE ?? join(homedir(), '.paperclip/auth.json'),
        'utf8',
      ),
    ),
  );
const token = store.success ? store.data.credentials[base]?.token : undefined;
if (!token) throw new Error(`not signed in to ${base}: run paperclipai auth login`);

const call = async <T>(method: string, path: string, schema: z.ZodType<T>, body?: unknown) => {
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    redirect: 'error',
    signal: AbortSignal.timeout(60_000),
  });
  const text = await response.text();
  if (!response.ok)
    throw new Error(`${method} ${path}: ${String(response.status)} ${text.slice(0, 500)}`);
  return schema.parse(JSON.parse(text));
};
const named = z.object({ id: z.guid(), name: z.string() });
const savedAgent = z.object({
  permissions: z.object({ canCreateAgents: z.boolean() }),
  access: z.object({ grants: z.array(z.object({ permissionKey: z.string() })) }),
});
const grantsOf = ({ access }: z.infer<typeof savedAgent>) =>
  excessGrants(access.grants.map(({ permissionKey }) => permissionKey));
const instructionFile = z.object({ content: z.string(), contentHash: z.string() });
const imported = z.object({
  company: z.object({ id: z.guid() }),
  agents: z.array(
    z.object({
      id: z.guid().nullable(),
      slug: z.string(),
      action: z.string(),
      reason: z.string().nullish(),
    }),
  ),
  warnings: z.array(z.string()),
});

const existing = await call('GET', '/companies', z.array(named));
for (const { company, files } of packages) {
  const matches = existing.filter(({ name }) => name === company.name);
  if (matches.length > 1) throw new Error(`more than one company is named ${company.name}`);
  // Created first, so the import below always targets a known company.
  const target = matches[0] ?? (await call('POST', '/companies', named, { name: company.name }));
  // Before the import, so no agent exists without these limits.
  await call('PATCH', `/companies/${target.id}`, z.unknown(), {
    description: company.description,
    // Refuses API keys and Google's paid credits, which are otherwise used when a quota runs out.
    aiBillingPolicy: 'subscription_only',
    // Second guard: stops everything at the first metered cent. Subscriptions count as $0.
    budgetMonthlyCents: 1,
  });
  // The import only warns and keeps the old text when an agent's instructions have changed.
  for (const { id, name } of await call('GET', `/companies/${target.id}/agents`, z.array(named))) {
    const agent = company.agents.find((candidate) => candidate.name === name);
    if (!agent) continue;
    const content = instructionsFor(root, agent).trim();
    const path = `/agents/${id}/instructions-bundle/file`;
    const saved = await call('GET', `${path}?path=AGENTS.md`, instructionFile);
    if (saved.content !== content)
      await call('PUT', path, z.unknown(), {
        ...{ path: 'AGENTS.md', content, baseHash: saved.contentHash },
      });
  }
  const result = await call('POST', '/companies/import', imported, {
    source: { type: 'inline', files, expectedFileCount: Object.keys(files).length },
    include: { company: false, agents: true, projects: false, issues: false, skills: false },
    target: { mode: 'existing_company', companyId: target.id },
    agents: 'all',
    collisionStrategy: 'replace',
    pauseAutomations: true,
  });
  // Paperclip records every run of its process adapter as "unpriced", and one such run would stop
  // the company. Local workers cannot reach a paid service, so only cloud agents keep that block.
  const allowUnpriced = (scopeType: 'company' | 'agent', scopeId: string, allow: boolean) =>
    call('POST', `/companies/${target.id}/budgets/policies`, z.unknown(), {
      ...{ scopeType, scopeId, amount: 1, hardStopEnabled: true },
      unpricedUsagePolicy: allow ? 'allow' : 'block',
    });
  await allowUnpriced('company', target.id, true);
  for (const { slug, id } of result.agents) {
    if (!id) continue;
    const agent = company.agents.find((candidate) => candidate.slug === slug);
    await allowUnpriced('agent', id, agent?.runtime === 'local');
    // Paperclip ignores the package here: a lead agent may hire until a person turns it off.
    await call('PATCH', `/agents/${id}/permissions`, z.unknown(), {
      ...{ canCreateAgents: false, canCreateSkills: false, canAssignTasks: true },
    });
    for (const permissionKey of grantsOf(await call('GET', `/agents/${id}`, savedAgent)))
      await call('PATCH', `/agents/${id}/permission-grants`, z.unknown(), {
        ...{ permissionKey, enabled: false },
      });
    const saved = await call('GET', `/agents/${id}`, savedAgent);
    if (saved.permissions.canCreateAgents || grantsOf(saved).length > 0)
      throw new Error(`${slug} still has more permissions than it should`);
    const { content } = await call(
      'GET',
      `/agents/${id}/instructions-bundle/file?path=AGENTS.md`,
      instructionFile,
    );
    if (!agent || content !== instructionsFor(root, agent).trim())
      throw new Error(`${slug} did not get its current instructions`);
  }
  for (const schema of companySchemas())
    await call('POST', `/companies/${target.id}/schemas`, z.unknown(), schema);
  console.log(`${company.name}: ${result.agents.length} agents imported, all paused`);
  for (const { slug, action, reason } of result.agents)
    if (action === 'skipped') console.log(`  skipped ${slug}: ${reason ?? 'no reason given'}`);
  for (const warning of result.warnings)
    if (!warning.endsWith('will be overwritten by import.')) console.log(`  warning: ${warning}`);
}
