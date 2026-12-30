import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';

import { parse } from 'yaml';

import { loadOrganization, organizationSchema } from './organization.ts';
import { adapterFor, excessGrants, renderCompany, type Host } from './render.ts';

const root = resolve(import.meta.dirname, '../..');
const companies = loadOrganization(root);
const host: Host = {
  repository: '/srv/repo',
  workspace: '/srv/workspace',
  node: '/opt/node/bin/node',
  codex: '/opt/codex/bin/codex',
  codexHome: '/srv/private/codex-agents',
  inferenceEnvFile: '/srv/private/inference.env',
};
const company = (change: (agents: Record<string, unknown>[]) => void, classes = ['public']) => {
  const agent = (slug: string, reports_to: string | null) => ({
    ...{ slug, name: slug, department: 'research', paperclip_role: 'general', reports_to },
    ...{ runtime: 'local', stage: 'planned', source: 'proposed' },
    instructions: 'Long enough instructions for a test.',
  });
  const agents: Record<string, unknown>[] = [agent('lead', null), agent('member', 'lead')];
  change(agents);
  const entry = { slug: 'test', name: 'Test', description: 'Test', data_classes: classes, agents };
  return organizationSchema.safeParse({ companies: [entry] });
};

await test('every requested department exists', () => {
  const departments = new Set(companies.flatMap(({ agents }) => agents.map((a) => a.department)));
  assert.deepEqual([...departments].sort(), [
    'engineering',
    'executive',
    'management',
    'personal-operations',
    'research',
  ]);
});

await test('invalid organizations are refused', () => {
  assert.equal(company(() => undefined).success, true);
  const refused: [string, (agents: Record<string, unknown>[]) => void, string[]?][] = [
    ['name that does not match the slug', (a) => Object.assign(a[1] ?? {}, { name: 'Other' })],
    ['two roots', (a) => Object.assign(a[1] ?? {}, { reports_to: null })],
    ['unknown manager', (a) => Object.assign(a[1] ?? {}, { reports_to: 'ghost' })],
    [
      'loop',
      (a) =>
        a.push({ ...a[1], slug: 'x', reports_to: 'y' }, { ...a[1], slug: 'y', reports_to: 'x' }),
    ],
    ['duplicate', (a) => a.push({ ...a[1] })],
    [
      'cloud agent beside internal data',
      (a) => Object.assign(a[1] ?? {}, { runtime: 'claude', access: 'read-only' }),
      ['public', 'internal'],
    ],
    [
      'cloud agent beside private data',
      (a) => Object.assign(a[1] ?? {}, { runtime: 'claude', access: 'read-only' }),
      ['private'],
    ],
  ];
  for (const [name, change, classes] of refused)
    assert.equal(company(change, classes).success, false, name);
});

await test('coding agents are confined and cannot use API keys or permission bypass', () => {
  for (const org of companies)
    for (const agent of org.agents.filter(({ runtime }) => ['claude', 'codex'].includes(runtime))) {
      const { config } = adapterFor(agent, org, 'x', host);
      const env = config.env as Record<string, string>;
      assert.equal(config.filesystemScope, 'workspace', agent.slug);
      assert.equal(config.networkScope, 'allowlist', agent.slug);
      assert.equal(config.engine, 'cli', agent.slug);
      assert.equal(env.ANTHROPIC_API_KEY, '', agent.slug);
      assert.equal(env.OPENAI_API_KEY, '', agent.slug);
      assert.doesNotMatch(JSON.stringify(config), /"dangerously\w+":true|--dangerously/);
    }
});

await test('the Codex sandbox can read its program and sign-in, and cannot renew the sign-in', () => {
  const org = companies[0];
  const agent = org?.agents.find(({ runtime }) => runtime === 'codex');
  assert.ok(org && agent);
  const { config } = adapterFor(agent, org, 'x', host);
  assert.equal(config.command, '/opt/codex/bin/codex');
  assert.deepEqual(config.filesystemExtraPaths, [
    { path: '/opt/node', access: 'ro' },
    { path: '/opt/codex', access: 'ro' },
    { path: '/srv/private/codex-agents/auth.json', access: 'ro' },
  ]);
  assert.deepEqual(config.networkAllowlist, ['chatgpt.com']);
});

await test('commands run by Codex keep the proxy that leads to Paperclip', () => {
  const org = companies[0];
  const agent = org?.agents.find(({ runtime }) => runtime === 'codex');
  assert.ok(org && agent);
  const env = adapterFor(agent, org, 'x', host).config.env as Record<string, string>;
  for (const name of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy'])
    assert.equal(env[name], 'http://127.0.0.1:31337', name);
  assert.equal(env.NODE_USE_ENV_PROXY, '1');
});

await test('excess permissions are everything beyond reading agents and assigning tasks', () => {
  assert.deepEqual(
    excessGrants([
      'agents:read',
      'tasks:assign',
      'tasks:assign_scope',
      'agents:configure',
      'agents:suggest-changes',
      'tools:manage_connections',
      'something:new',
    ]),
    ['agents:configure', 'agents:suggest-changes', 'tools:manage_connections', 'something:new'],
  );
});

await test('Codex agents use their own sign-in; other agents are not given it', () => {
  for (const org of companies)
    for (const agent of org.agents) {
      const config = JSON.stringify(adapterFor(agent, org, 'x', host).config);
      const own = config.includes('"CODEX_HOME":"/srv/private/codex-agents"');
      assert.equal(own, agent.runtime === 'codex', agent.slug);
      assert.equal(config.includes('codex-agents'), agent.runtime === 'codex', agent.slug);
    }
});

await test('Gemini agents never run with blanket approval', () => {
  for (const org of companies)
    for (const agent of org.agents.filter(({ runtime }) => runtime === 'gemini'))
      assert.equal(
        adapterFor(agent, org, 'x', host).config.acpxPermissionMode,
        'approve-paperclip',
      );
});

await test('agents are rendered without timers, hiring rights or a usable paid budget', () => {
  for (const org of companies) {
    const files = renderCompany(root, org, host);
    const extension = parse(files['.paperclip.yaml'] ?? '') as {
      agents: Record<string, Record<string, never>>;
    };
    assert.equal(Object.keys(files).length, org.agents.length + 2);
    for (const agent of Object.values(extension.agents)) {
      assert.deepEqual(agent.runtime, {
        heartbeat: { enabled: false, wakeOnAssignment: true, maxConcurrentRuns: 1 },
      });
      assert.deepEqual(agent.permissions, { canCreateAgents: false });
      assert.equal(agent.budgetMonthlyCents, 1);
    }
  }
});

await test('the inference secret is referenced by file, never embedded', () => {
  const text = companies.map((org) => JSON.stringify(renderCompany(root, org, host))).join('');
  assert.match(text, /--env-file=\/srv\/private\/inference\.env/);
  assert.doesNotMatch(text, /AETHERION_INFERENCE_SECRET/);
});

await test("the package stays within Paperclip's small YAML parser", () => {
  for (const org of companies) {
    const yaml = renderCompany(root, org, host)['.paperclip.yaml'] ?? '';
    // Every line is a key, a list item, or both; values are plain scalars or one-line JSON strings.
    for (const line of yaml.trimEnd().split('\n'))
      assert.match(
        line,
        /^ *(- )?([\w-]+:( |$))?("(\\.|[^"\\])*"|true|false|null|\d+|\[\]|\{\})?$/,
      );
  }
});
