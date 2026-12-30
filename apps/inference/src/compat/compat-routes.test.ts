import assert from 'node:assert/strict';
import test from 'node:test';

import { INFERENCE_KEY_HEADER, inferenceError, LlmGate } from '@aetherion/llm';

import {
  capturingLogger,
  doneEvent,
  fakeAdapter,
  modelsConfig,
  serviceWith,
} from '../../test/support/fakes.ts';
import { buildServer } from '../server.ts';
import { parseClientDirectory } from './client-directory.ts';

const SECRET = 's'.repeat(40);
const KEY = 'k'.repeat(40);
const auth = { authorization: `Bearer ${KEY}` };
const yaml = `clients:
  - { id: n8n, key_env: AETHERION_CLIENT_KEY_N8N, roles: [router], priority: background, timeout_seconds: 30 }`;

const setup = (fake = fakeAdapter(), text = yaml) => {
  const gate = new LlmGate();
  const { service } = serviceWith(fake.adapter, { gate });
  const clients = parseClientDirectory(text, { AETHERION_CLIENT_KEY_N8N: KEY }, SECRET);
  if (!clients.ok) throw new Error(clients.error.message);
  const app = buildServer({
    service,
    readiness: {
      ollama: () => Promise.resolve(true),
      gate: () => gate.metrics(),
      residency: () => ({ coldLoads: 0, contextReloads: 0, evictions: 0, notResidentAfter: 0 }),
    },
    secret: SECRET,
    logger: capturingLogger().logger,
    compat: { clients: clients.value, models: modelsConfig },
  });
  return { app, fake, gate };
};
const ask = (extra: Record<string, unknown> = {}) => ({
  model: 'aetherion-router',
  messages: [{ role: 'user', content: 'hi' }],
  ...extra,
});

await test('with no client configured the compatibility routes do not exist', async () => {
  const { app } = setup(fakeAdapter(), 'clients: []');
  const headers = { ...auth, [INFERENCE_KEY_HEADER]: SECRET };
  const chat = await app.inject({ method: 'POST', url: '/api/chat', headers, payload: ask() });
  assert.equal(chat.statusCode, 404);
});

await test('client keys and the internal secret do not open each other’s routes', async () => {
  const { app, fake } = setup();
  const attempts = [
    { url: '/api/chat', headers: {} },
    { url: '/api/chat', headers: { authorization: 'Bearer wrong' } },
    { url: '/v1/chat/completions', headers: { authorization: `Bearer ${SECRET}` } },
    { url: '/v1/chat/completions', headers: { [INFERENCE_KEY_HEADER]: SECRET } },
    { url: '/v1/generate', headers: auth },
  ];
  for (const { url, headers } of attempts) {
    const response = await app.inject({ method: 'POST', url, headers, payload: ask() });
    assert.equal(response.statusCode, 401, url);
  }
  assert.equal(fake.streams.length, 0);
});

await test('a client sees and uses only its own roles, never model tags', async () => {
  const { app, fake } = setup();
  const tags = await app.inject({ method: 'GET', url: '/api/tags', headers: auth });
  const models = await app.inject({ method: 'GET', url: '/v1/models', headers: auth });
  assert.deepEqual(tags.json(), {
    models: [{ name: 'aetherion-router', model: 'aetherion-router' }],
  });
  assert.doesNotMatch(models.body, /qwen/);
  for (const model of ['aetherion-chat', 'qwen3.5:9b']) {
    const payload = ask({ model });
    const response = await app.inject({ method: 'POST', url: '/api/chat', headers: auth, payload });
    assert.equal(response.statusCode, 404);
  }
  assert.equal(fake.streams.length, 0);
});

await test('native chat keeps num_ctx under server control and applies format and token limits', async () => {
  const { app, fake } = setup();
  const response = await app.inject({
    method: 'POST',
    url: '/api/chat',
    headers: auth,
    payload: ask({ stream: false, format: 'json', options: { num_ctx: 99, num_predict: 50 } }),
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json<{ message: { content: string } }>().message.content, 'Hello');
  assert.equal(fake.streams[0]?.snapshot.numCtx, 16384);
  assert.equal(fake.streams[0]?.request.format, 'json');
  assert.equal(fake.streams[0]?.request.maxTokens, 50);
  assert.equal('options' in (fake.streams[0]?.request ?? {}), false);
});

await test('native streaming ends with one done line', async () => {
  const { app } = setup();
  const url = '/api/chat';
  const response = await app.inject({ method: 'POST', url, headers: auth, payload: ask() });
  const lines = response.body
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as { done: boolean });
  assert.deepEqual(
    lines.map(({ done }) => done),
    [false, false, true],
  );
});

await test('a prompt larger than the context is refused before the gate', async () => {
  const { app, fake } = setup();
  const payload = ask({ messages: [{ role: 'user', content: 'x'.repeat(70_000) }] });
  const response = await app.inject({ method: 'POST', url: '/api/chat', headers: auth, payload });
  assert.equal(response.statusCode, 400);
  assert.equal(fake.streams.length, 0);
});

await test('an outage before output is an HTTP error in both dialects', async () => {
  const down = () =>
    fakeAdapter({
      stream: async function* () {
        await Promise.resolve();
        yield {
          type: 'error',
          error: inferenceError('INFERENCE_UNAVAILABLE', 'Ollama is unavailable'),
          partial: false,
        };
      },
    });
  for (const url of ['/api/chat', '/v1/chat/completions']) {
    const { app } = setup(down());
    const payload = ask({ stream: true });
    const response = await app.inject({ method: 'POST', url, headers: auth, payload });
    assert.equal(response.statusCode, 503, url);
  }
});

await test('chat completions maps a tool round trip and structured output', async () => {
  const { app, fake } = setup(
    fakeAdapter({
      stream: async function* () {
        await Promise.resolve();
        const done = doneEvent(3);
        yield done.type === 'done'
          ? { ...done, toolCalls: [{ name: 'lookup', arguments: { q: 'b' } }] }
          : done;
      },
    }),
  );
  const fn = { name: 'lookup', arguments: '{"q":"a"}' };
  const response = await app.inject({
    method: 'POST',
    url: '/v1/chat/completions',
    headers: auth,
    payload: ask({
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'find a' }] },
        {
          role: 'assistant',
          content: null,
          tool_calls: [{ id: 'c1', type: 'function', function: fn }],
        },
        { role: 'tool', tool_call_id: 'c1', content: 'found' },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'x', schema: { type: 'object' } },
      },
      max_tokens: 9,
    }),
  });
  const { choices } = response.json<{
    choices: {
      finish_reason: string;
      message: { tool_calls: { function: { arguments: string } }[] };
    }[];
  }>();
  assert.equal(choices[0]?.finish_reason, 'tool_calls');
  assert.equal(choices[0]?.message.tool_calls[0]?.function.arguments, '{"q":"b"}');
  const sent = fake.streams[0]?.request;
  assert.equal(sent?.messages[2]?.tool_name, 'lookup');
  assert.deepEqual(sent?.format, { type: 'object' });
  assert.equal(sent?.maxTokens, 9);
});

await test('chat completions streams server-sent events with usage on request', async () => {
  const { app } = setup();
  const response = await app.inject({
    method: 'POST',
    url: '/v1/chat/completions',
    headers: auth,
    payload: ask({ stream: true, stream_options: { include_usage: true } }),
  });
  assert.match(response.headers['content-type'] ?? '', /text\/event-stream/);
  assert.match(response.body, /"content":"Hel"/);
  assert.match(response.body, /"total_tokens":6/);
  assert.ok(response.body.endsWith('data: [DONE]\n\n'));
});

await test('weak, repeated or missing keys refuse the whole client file without showing them', () => {
  const second = `${yaml}\n  - { id: b, key_env: AETHERION_CLIENT_KEY_B, roles: [chat], priority: background, timeout_seconds: 30 }`;
  const cases: [string, Record<string, string>][] = [
    [yaml, {}],
    [yaml, { AETHERION_CLIENT_KEY_N8N: 'short' }],
    [yaml, { AETHERION_CLIENT_KEY_N8N: SECRET }],
    [second, { AETHERION_CLIENT_KEY_N8N: KEY, AETHERION_CLIENT_KEY_B: KEY }],
  ];
  for (const [text, env] of cases) {
    const parsed = parseClientDirectory(text, env, SECRET);
    assert.equal(parsed.ok, false);
    if (!parsed.ok) assert.doesNotMatch(parsed.error.message, /short|kkk|sss/);
  }
});
