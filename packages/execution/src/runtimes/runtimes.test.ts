import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { createFakeInferenceClient } from '@aetherion/llm/testing';

import { openFileLedger } from '../executor/usage.ts';
import { agentTaskSchema } from '../contracts/agent-task.ts';
import { inferenceTaskSchema } from '../contracts/inference-task.ts';
import { buildRegistry } from '../registry/build-registry.ts';
import { parseRuntimesConfig } from '../registry/runtimes-config.ts';
import { mockDescriptor } from '../testing/mock-runtimes.ts';
import { claudeCodeCli, codexCli, geminiCli } from './agent-clis.ts';
import { createAgentRuntime } from './agent.ts';
import { createExternalApiRuntime } from './external-api.ts';
import { createOllamaRuntime } from './ollama.ts';
import { runProcess, type ProcessRequest } from './run-process.ts';
import { createWorkspaceCheck } from './workspace.ts';

const temp = async (t: { after: (fn: () => Promise<void>) => void }) => {
  const path = await realpath(await mkdtemp(join(tmpdir(), 'execution-')));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
};
const agentTask = (mode: 'read-only' | 'workspace-write' = 'read-only') =>
  agentTaskSchema.parse({
    kind: 'agent',
    id: 'a',
    type: 'software_engineering',
    instruction: 'secret plan; rm -rf /',
    workspace: '/work',
    mode,
    budget: { timeoutMs: 1000, maxTokens: 10 },
  });
const inferenceTask = inferenceTaskSchema.parse({
  kind: 'inference',
  id: 'i',
  type: 'synthesis',
  messages: [{ role: 'user', content: 'x' }],
  budget: { timeoutMs: 1000, maxTokens: 10 },
});
const runOptions = () => ({
  signal: new AbortController().signal,
  deadline: new Date(Date.now() + 1000),
  maxOutputTokens: 7,
});

await test('no CLI is ever given a permission bypass, and read-only stays read-only', () => {
  for (const cli of [claudeCodeCli, codexCli, geminiCli]) {
    for (const mode of ['read-only', 'workspace-write'] as const) {
      const args = cli.args(agentTask(mode)).join(' ');
      assert.doesNotMatch(args, /dangerous|yolo|bypass|full-access|skip-trust|secret plan/i);
    }
  }
  assert.match(claudeCodeCli.args(agentTask()).join(' '), /--tools Read,Glob,Grep$/);
  assert.match(codexCli.args(agentTask()).join(' '), /--sandbox read-only/);
  assert.match(geminiCli.args(agentTask()).join(' '), /--approval-mode plan/);
});

await test('an agent gets its prompt on stdin and nothing from the parent environment', async () => {
  const requests: ProcessRequest[] = [];
  const runtime = createAgentRuntime({
    descriptor: mockDescriptor('claude', 'agent'),
    cli: claudeCodeCli,
    home: '/agent-home',
    path: '/usr/bin',
    runner: (request) => {
      requests.push(request);
      const stdout = JSON.stringify({
        type: 'result',
        is_error: false,
        result: 'done',
        usage: { input_tokens: 3, cache_read_input_tokens: 4, output_tokens: 2 },
      });
      return Promise.resolve({ status: 'exited', code: 0, stdout });
    },
  });
  const result = await runtime.run(agentTask(), { signal: new AbortController().signal });
  assert.deepEqual(result, { ok: true, value: { report: 'done', tokensIn: 7, tokensOut: 2 } });
  assert.equal(requests[0]?.stdin, 'secret plan; rm -rf /');
  assert.equal(requests[0]?.cwd, '/work');
  assert.deepEqual(Object.keys(requests[0]?.env ?? {}), ['PATH', 'HOME', 'LANG', 'NO_COLOR']);
});

await test('codex and gemini output is read, and unreadable output is an error', () => {
  const events = [
    { type: 'thread.started', thread_id: 'x' },
    { type: 'item.completed', item: { type: 'agent_message', text: 'answer' } },
    { type: 'turn.completed', usage: { input_tokens: 5, output_tokens: 6 } },
  ];
  assert.deepEqual(codexCli.parse(events.map((event) => JSON.stringify(event)).join('\n')), {
    ok: true,
    value: { report: 'answer', tokensIn: 5, tokensOut: 6 },
  });
  const stats = { models: { m: { tokens: { prompt: 1, candidates: 2 } } } };
  assert.deepEqual(geminiCli.parse(JSON.stringify({ response: 'answer', stats })), {
    ok: true,
    value: { report: 'answer', tokensIn: 1, tokensOut: 2 },
  });
  for (const cli of [claudeCodeCli, codexCli, geminiCli])
    assert.equal(cli.parse('not json').ok, false);
});

await test('stopping a process also stops what it started', async () => {
  const controller = new AbortController();
  const script = `
    const child = require('node:child_process').spawn('sleep', ['60'], { stdio: 'ignore' });
    process.stdout.write(String(child.pid));
    setInterval(() => {}, 1000);`;
  const running = runProcess({
    command: process.execPath,
    args: ['-e', script],
    cwd: '/',
    env: { PATH: process.env.PATH ?? '' },
    stdin: '',
    signal: controller.signal,
  });
  setTimeout(() => controller.abort(), 400);
  const startedAt = Date.now();
  assert.deepEqual(await running, { status: 'stopped' });
  assert.ok(Date.now() - startedAt < 4000);
});

await test('a missing program is reported, not thrown', async () => {
  const result = await runProcess({
    command: 'no-such-program-here',
    args: [],
    cwd: '/',
    env: { PATH: '/usr/bin' },
    stdin: '',
    signal: new AbortController().signal,
  });
  assert.equal(result.status, 'not_started');
});

await test('only real folders inside an approved root, without an env file, are approved', async (t) => {
  const root = await temp(t);
  await mkdir(join(root, 'approved', 'repo'), { recursive: true });
  await mkdir(join(root, 'approved', 'with-env'));
  await writeFile(join(root, 'approved', 'with-env', '.env'), '');
  await writeFile(join(root, 'approved', 'repo', '.env.example'), '');
  await mkdir(join(root, 'approved-other'));
  await symlink(join(root, 'approved-other'), join(root, 'approved', 'link'));
  const check = createWorkspaceCheck([join(root, 'approved')]);
  assert.equal(await check(join(root, 'approved', 'repo')), true);
  for (const path of ['approved/with-env', 'approved/link', 'approved-other', 'approved/none'])
    assert.equal(await check(join(root, path)), false, path);
  assert.equal(await check('approved/repo'), false);
});

await test('the Ollama runtime reports readiness and names a role, never a model', async () => {
  const build = (ollamaReady: boolean) =>
    createOllamaRuntime({
      client: createFakeInferenceClient({ ollamaReady }),
      descriptor: mockDescriptor('local', 'local'),
      role: 'router',
      think: false,
      maxQueued: 4,
    });
  const { signal } = new AbortController();
  assert.deepEqual(await build(true).health(signal), { status: 'ready' });
  assert.deepEqual(await build(false).health(signal), { status: 'down' });
  const result = await build(true).run(inferenceTask, runOptions());
  assert.equal(result.ok, true);
});

await test('external API errors map to codes that end the task, without retries', async () => {
  const run = (status: number) =>
    createExternalApiRuntime({
      descriptor: mockDescriptor('api', 'external'),
      baseUrl: 'https://api.example.test/v1',
      model: 'm',
      apiKey: 'key',
      fetch: () => Promise.resolve(new Response('{}', { status })),
    }).run(inferenceTask, runOptions());
  const codes = [];
  for (const status of [401, 402, 429, 500, 200]) {
    const result = await run(status);
    codes.push(result.ok ? 'ok' : result.error.code);
  }
  assert.deepEqual(codes, [
    'AUTH_REQUIRED',
    'PROVIDER_LIMIT',
    'PROVIDER_LIMIT',
    'FAILED',
    'INVALID_OUTPUT',
  ]);
  assert.throws(() =>
    createExternalApiRuntime({
      descriptor: mockDescriptor('api', 'external'),
      baseUrl: 'http://api.example.test',
      model: 'm',
      apiKey: 'key',
    }),
  );
});

await test('the committed config keeps every off-machine runtime disabled', async () => {
  const path = new URL('../../../../config/runtimes.yaml', import.meta.url);
  const text = await readFile(path, 'utf8');
  const config = parseRuntimesConfig(text);
  assert.ok(config.ok);
  assert.equal(config.value.egress_enabled, false);
  assert.deepEqual(config.value.approved_workspaces, []);
  const registry = buildRegistry(config.value, { client: createFakeInferenceClient(), env: {} });
  for (const { descriptor } of registry.list())
    assert.equal(descriptor.enabled, descriptor.kind === 'local', descriptor.id);
  const enabled = parseRuntimesConfig(text.replaceAll('enabled: false', 'enabled: true'));
  assert.equal(enabled.ok, false); // an enabled agent without its own home is refused
  assert.equal(parseRuntimesConfig(text.replace('approved-code]', 'private]')).ok, false);
});

await test('the usage file survives a restart and refuses a damaged line', async (t) => {
  const path = join(await temp(t), 'state', 'usage.jsonl');
  const at = new Date();
  const entry = { taskId: 't', runtimeId: 'r', outcome: 'accepted', durationMs: 1 };
  const ledger = await openFileLedger(path);
  await ledger.record({ ...entry, at: at.toISOString(), tokensIn: 2, tokensOut: 3 });
  assert.deepEqual((await openFileLedger(path)).today('r', at), { requests: 1, tokens: 5 });
  await writeFile(path, '{"broken"');
  await assert.rejects(openFileLedger(path));
});
