import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { prefixClassifier } from './classify.ts';
import type { DelegatedTask } from './contracts.ts';
import { handleRequest } from './gateway.ts';
import {
  createFileCorrelationStore,
  createPaperclipDelegation,
  PAPERCLIP_SCHEMA,
} from './paperclip.ts';
import { createFakeChannel, createStaticLocalAnswer } from './testing/fakes.ts';

const BASE = 'http://127.0.0.1:3100';
const COMPANY = 'co-1';

type Call = { readonly method: string; readonly url: string; readonly body: unknown };
type Route = readonly [(call: Call) => boolean, (call: Call) => Response | Promise<Response>];

/** A fetch stub that routes by method + url suffix and records every call. */
const scripted = (
  routes: readonly Route[],
): { readonly fetch: typeof globalThis.fetch; readonly calls: Call[] } => {
  const calls: Call[] = [];
  const fetch: typeof globalThis.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? 'GET').toUpperCase();
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const call: Call = { method, url, body };
    calls.push(call);
    for (const [match, handle] of routes) if (match(call)) return Promise.resolve(handle(call));
    throw new Error(`no route for ${method} ${url}`);
  };
  return { fetch, calls };
};

const json = (value: unknown, status = 200): Response =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

const task = (over: Partial<DelegatedTask> = {}): DelegatedTask => ({
  correlationId: 'corr-1',
  idempotencyKey: 'idem-1',
  type: 'tool_workflow',
  dataClass: 'private',
  title: 'Draft the weekly update',
  description: 'Summarize this week.',
  acceptance: ['A summary is produced.'],
  ...over,
});

const record = (value: unknown): Record<string, unknown> => value as Record<string, unknown>;

const isIssuesPost = (c: Call): boolean =>
  c.method === 'POST' && c.url.endsWith(`/companies/${COMPANY}/issues`);
const isIssueGet = (id: string) => (c: Call) =>
  c.method === 'GET' && c.url.endsWith(`/issues/${id}`);
const isCommentsGet = (id: string) => (c: Call) =>
  c.method === 'GET' && c.url.endsWith(`/issues/${id}/comments`);

void test('schema block names stay in step with task-contract.ts', () => {
  assert.deepEqual(PAPERCLIP_SCHEMA, {
    task: 'aetherion-task',
    result: 'aetherion-result',
    version: 1,
  });
});

void test('submit posts an aetherion-task block with auth and returns the correlation id', async () => {
  const { fetch, calls } = scripted([[isIssuesPost, () => json({ id: 'iss-9' }, 201)]]);
  const del = createPaperclipDelegation({
    baseUrl: BASE,
    token: 't0ken',
    companyId: COMPANY,
    fetch,
  });
  const out = await del.submit(task());
  assert.ok(out.ok && out.value.correlationId === 'corr-1');
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.ok(call);
  assert.equal(call.url, `${BASE}/api/companies/${COMPANY}/issues`);
  const body = record(call.body);
  assert.equal(body['title'], 'Draft the weekly update');
  assert.equal(body['idempotencyKey'], 'idem-1');
  const blocks = body['schemaBlocks'] as readonly Record<string, unknown>[];
  const [block] = blocks;
  assert.ok(block);
  assert.equal(block['schema'], 'aetherion-task');
  assert.equal(block['version'], 1);
  assert.deepEqual(block['data'], {
    type: 'tool_workflow',
    dataClass: 'private',
    acceptance: ['A summary is produced.'],
  });
});

void test('submit is idempotent: a repeat key creates one issue and returns the first correlation id', async () => {
  const { fetch, calls } = scripted([[isIssuesPost, () => json({ id: 'iss-9' }, 201)]]);
  const del = createPaperclipDelegation({ baseUrl: BASE, token: 't', companyId: COMPANY, fetch });
  const first = await del.submit(task({ correlationId: 'corr-a' }));
  const again = await del.submit(task({ correlationId: 'corr-b' }));
  assert.ok(first.ok && first.value.correlationId === 'corr-a');
  assert.ok(again.ok && again.value.correlationId === 'corr-a');
  assert.equal(calls.filter((c) => c.method === 'POST').length, 1);
});

void test('status maps Paperclip states onto the bridge states', async () => {
  const cases: readonly (readonly [string, string, boolean])[] = [
    ['todo', 'submitted', false],
    ['backlog', 'submitted', false],
    ['in_progress', 'in_progress', false],
    ['blocked', 'blocked', true],
    ['cancelled', 'cancelled', true],
  ];
  for (const [paperclip, expected, hasReason] of cases) {
    const { fetch } = scripted([
      [isIssuesPost, () => json({ id: 'iss-1' }, 201)],
      [isIssueGet('iss-1'), () => json({ status: paperclip })],
    ]);
    const del = createPaperclipDelegation({ baseUrl: BASE, token: 't', companyId: COMPANY, fetch });
    await del.submit(task());
    const status = await del.status('corr-1');
    assert.ok(status.ok, `${paperclip} ok`);
    assert.equal(status.value.state, expected, `${paperclip} -> ${expected}`);
    assert.equal(status.value.reason !== undefined, hasReason, `${paperclip} reason`);
  }
});

void test('in_review is surfaced as an approval request (reason mentions approval)', async () => {
  const { fetch } = scripted([
    [isIssuesPost, () => json({ id: 'iss-1' }, 201)],
    [isIssueGet('iss-1'), () => json({ status: 'in_review' })],
  ]);
  const del = createPaperclipDelegation({ baseUrl: BASE, token: 't', companyId: COMPANY, fetch });
  await del.submit(task());
  const status = await del.status('corr-1');
  assert.ok(status.ok && status.value.state === 'blocked');
  assert.match(status.value.reason ?? '', /approval/i);
});

void test('done reads the aetherion-result answer from the issue comments', async () => {
  const { fetch } = scripted([
    [isIssuesPost, () => json({ id: 'iss-1' }, 201)],
    [isIssueGet('iss-1'), () => json({ status: 'done' })],
    [
      isCommentsGet('iss-1'),
      () =>
        json([
          { blocks: [{ schema: 'other', version: 1, data: {} }] },
          {
            blocks: [
              { schema: 'aetherion-result', version: 1, data: { answer: 'Here is the summary.' } },
            ],
          },
        ]),
    ],
  ]);
  const del = createPaperclipDelegation({ baseUrl: BASE, token: 't', companyId: COMPANY, fetch });
  await del.submit(task());
  const status = await del.status('corr-1');
  assert.ok(status.ok && status.value.state === 'completed');
  assert.equal(status.value.result, 'Here is the summary.');
});

void test('done with no result block still completes with a fallback message', async () => {
  const { fetch } = scripted([
    [isIssuesPost, () => json({ id: 'iss-1' }, 201)],
    [isIssueGet('iss-1'), () => json({ status: 'done' })],
    [isCommentsGet('iss-1'), () => json({ items: [{ blocks: [] }] })],
  ]);
  const del = createPaperclipDelegation({ baseUrl: BASE, token: 't', companyId: COMPANY, fetch });
  await del.submit(task());
  const status = await del.status('corr-1');
  assert.ok(status.ok && status.value.state === 'completed');
  assert.equal(status.value.result, 'Task completed.');
});

void test('an unrecognized, very long Paperclip status is handled (blocked), never thrown across the port', async () => {
  const huge = `weird_${'x'.repeat(600)}`;
  const { fetch } = scripted([
    [isIssuesPost, () => json({ id: 'iss-1' }, 201)],
    [isIssueGet('iss-1'), () => json({ status: huge })],
  ]);
  const del = createPaperclipDelegation({ baseUrl: BASE, token: 't', companyId: COMPANY, fetch });
  await del.submit(task());
  const status = await del.status('corr-1');
  assert.ok(status.ok && status.value.state === 'blocked');
  assert.ok((status.value.reason ?? '').length <= 500);
});

void test('a 400 is VALIDATION_FAILED and a 429 is retried as transient', async () => {
  const bad = scripted([[isIssuesPost, () => json({ error: 'bad block' }, 400)]]);
  const del1 = createPaperclipDelegation({
    baseUrl: BASE,
    token: 't',
    companyId: COMPANY,
    fetch: bad.fetch,
  });
  const r1 = await del1.submit(task());
  assert.ok(!r1.ok && r1.error.code === 'VALIDATION_FAILED');
  assert.equal(bad.calls.length, 1);

  const limited = scripted([[isIssuesPost, () => json({ error: 'slow down' }, 429)]]);
  const del2 = createPaperclipDelegation({
    baseUrl: BASE,
    token: 't',
    companyId: COMPANY,
    fetch: limited.fetch,
    maxRetries: 2,
    retryDelayMs: 0,
  });
  const r2 = await del2.submit(task());
  assert.ok(!r2.ok && r2.error.code === 'UNAVAILABLE');
  assert.equal(limited.calls.length, 3);
});

void test('status for an unknown correlation id is a CONFLICT, not a guessed issue', async () => {
  const { fetch, calls } = scripted([]);
  const del = createPaperclipDelegation({ baseUrl: BASE, token: 't', companyId: COMPANY, fetch });
  const status = await del.status('never-submitted');
  assert.ok(!status.ok && status.error.code === 'CONFLICT');
  assert.equal(calls.length, 0);
});

void test('a 409 is CONFLICT and a 403 is FORBIDDEN, neither retried', async () => {
  const conflict = scripted([[isIssuesPost, () => json({ error: 'held' }, 409)]]);
  const del1 = createPaperclipDelegation({
    baseUrl: BASE,
    token: 't',
    companyId: COMPANY,
    fetch: conflict.fetch,
  });
  const r1 = await del1.submit(task());
  assert.ok(!r1.ok && r1.error.code === 'CONFLICT');
  assert.equal(conflict.calls.length, 1);

  const forbidden = scripted([[isIssuesPost, () => json({ error: 'nope' }, 403)]]);
  const del2 = createPaperclipDelegation({
    baseUrl: BASE,
    token: 't',
    companyId: COMPANY,
    fetch: forbidden.fetch,
  });
  const r2 = await del2.submit(task());
  assert.ok(!r2.ok && r2.error.code === 'FORBIDDEN');
  assert.equal(forbidden.calls.length, 1);
});

void test('a network error retries up to the bound then returns UNAVAILABLE', async () => {
  const { fetch, calls } = scripted([
    [
      isIssuesPost,
      () => {
        throw new Error('ECONNREFUSED');
      },
    ],
  ]);
  const del = createPaperclipDelegation({
    baseUrl: BASE,
    token: 't',
    companyId: COMPANY,
    fetch,
    maxRetries: 2,
    retryDelayMs: 0,
  });
  const out = await del.submit(task());
  assert.ok(!out.ok && out.error.code === 'UNAVAILABLE');
  assert.equal(calls.length, 3);
});

void test('a 500 then a 201 succeeds after one retry', async () => {
  let n = 0;
  const { fetch, calls } = scripted([
    [
      isIssuesPost,
      () => {
        n += 1;
        return n === 1 ? json({ error: 'boom' }, 500) : json({ id: 'iss-2' }, 201);
      },
    ],
  ]);
  const del = createPaperclipDelegation({
    baseUrl: BASE,
    token: 't',
    companyId: COMPANY,
    fetch,
    retryDelayMs: 0,
  });
  const out = await del.submit(task());
  assert.ok(out.ok && out.value.correlationId === 'corr-1');
  assert.equal(calls.length, 2);
});

void test('a non-loopback base URL is refused at construction', () => {
  assert.throws(
    () =>
      createPaperclipDelegation({
        baseUrl: 'https://paperclip.example.com',
        token: 't',
        companyId: COMPANY,
      }),
    /loopback or Tailscale/,
  );
});

void test('end to end: owner /task request delegates through the real adapter and notifies', async () => {
  const { fetch } = scripted([
    [isIssuesPost, () => json({ id: 'iss-7' }, 201)],
    [isIssueGet('iss-7'), () => json({ status: 'done' })],
    [
      isCommentsGet('iss-7'),
      () =>
        json([
          { blocks: [{ schema: 'aetherion-result', version: 1, data: { answer: 'All done.' } }] },
        ]),
    ],
  ]);
  const channel = createFakeChannel();
  let counter = 0;
  const outcome = await handleRequest(
    {
      channel: 'telegram',
      senderId: 'owner-1',
      text: '/task write the update',
      receivedAt: '2027-01-02T09:00:00.000Z',
    },
    {
      owner: { channel: 'telegram', id: 'owner-1' },
      classify: prefixClassifier(),
      localAnswer: createStaticLocalAnswer('unused'),
      delegation: createPaperclipDelegation({
        baseUrl: BASE,
        token: 't',
        companyId: COMPANY,
        fetch,
      }),
      channel,
      newId: () => `id${String((counter += 1))}`,
    },
  );
  assert.ok(outcome.ok, 'handleRequest ok');
  assert.equal(outcome.value.decision, 'delegated');
  assert.deepEqual(outcome.value.notified, ['progress', 'result']);
  const result = channel.sent.find((n) => n.kind === 'result');
  assert.equal(result?.text, 'All done.');
});

void test('a cancelled Paperclip task maps to the terminal cancelled state', async () => {
  const { fetch } = scripted([
    [isIssuesPost, () => json({ id: 'iss-1' }, 201)],
    [isIssueGet('iss-1'), () => json({ status: 'cancelled' })],
  ]);
  const del = createPaperclipDelegation({ baseUrl: BASE, token: 't', companyId: COMPANY, fetch });
  await del.submit(task());
  const status = await del.status('corr-1');
  assert.ok(status.ok && status.value.state === 'cancelled');
  assert.match(status.value.reason ?? '', /cancelled/i);
});

void test('a durable file store survives a restart: dedupe and status both recover', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'openclaw-store-'));
  const path = join(dir, 'correlations.jsonl');
  try {
    // First process: submit once.
    const first = scripted([[isIssuesPost, () => json({ id: 'iss-42' }, 201)]]);
    const del1 = createPaperclipDelegation({
      baseUrl: BASE,
      token: 't',
      companyId: COMPANY,
      fetch: first.fetch,
      store: createFileCorrelationStore(path),
    });
    const s1 = await del1.submit(task({ correlationId: 'corr-x' }));
    assert.ok(s1.ok && s1.value.correlationId === 'corr-x');

    // Second process: a fresh adapter + fresh store reading the same file.
    const second = scripted([
      [isIssuesPost, () => json({ id: 'iss-should-not-happen' }, 201)],
      [isIssueGet('iss-42'), () => json({ status: 'in_progress' })],
    ]);
    const del2 = createPaperclipDelegation({
      baseUrl: BASE,
      token: 't',
      companyId: COMPANY,
      fetch: second.fetch,
      store: createFileCorrelationStore(path),
    });
    // Re-submitting the same message does not create a second issue (dedupe survived restart).
    const again = await del2.submit(task({ correlationId: 'corr-y' }));
    assert.ok(again.ok && again.value.correlationId === 'corr-x');
    assert.equal(second.calls.filter((c) => c.method === 'POST').length, 0);
    // And status for the original correlation id still resolves the issue after restart.
    const status = await del2.status('corr-x');
    assert.ok(status.ok && status.value.state === 'in_progress');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

void test('a corrupt or partial trailing line in the store is skipped, not fatal', () => {
  const dir = mkdtempSync(join(tmpdir(), 'openclaw-store-'));
  const path = join(dir, 'correlations.jsonl');
  try {
    // A good record, then a line cut short by a crash mid-append.
    appendFileSync(
      path,
      `${JSON.stringify({ idempotencyKey: 'idem-1', correlationId: 'corr-1', issueId: 'iss-1' })}\n`,
    );
    appendFileSync(path, '{"idempotencyKey":"idem-2","corr');
    const store = createFileCorrelationStore(path);
    assert.equal(store.byCorrelation('corr-1')?.issueId, 'iss-1');
    assert.equal(store.byKey('idem-2'), undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
