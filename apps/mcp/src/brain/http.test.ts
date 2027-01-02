import assert from 'node:assert/strict';
import { type AddressInfo } from 'node:net';
import test from 'node:test';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';

import { searchOk, startFakeApi, statsBody } from '@aetherion/shared/testing';
import { createBrainApiClient } from '@aetherion/shared';

import { createBrainHttpServer, MCP_HTTP_PATH } from './http.ts';

const KEY = 'k'.repeat(40);
const TOKEN = 'secret-mcp-token';

const listen = (server: ReturnType<typeof createBrainHttpServer>): Promise<number> =>
  new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
  });

const withServer = async (
  answer: Parameters<typeof startFakeApi>[0],
  run: (base: string, api: Awaited<ReturnType<typeof startFakeApi>>) => Promise<void>,
) => {
  const api = await startFakeApi(answer);
  const server = createBrainHttpServer({
    client: createBrainApiClient({ baseUrl: api.url, serviceKey: KEY }),
    token: TOKEN,
  });
  const port = await listen(server);
  try {
    await run(`http://127.0.0.1:${String(port)}`, api);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await api.close();
  }
};

const connect = async (base: string, token: string | undefined) => {
  const transport = new StreamableHTTPClientTransport(new URL(`${base}${MCP_HTTP_PATH}`), {
    requestInit: token === undefined ? {} : { headers: { authorization: `Bearer ${token}` } },
  });
  const mcp = new Client({ name: 'test', version: '0.0.0' });
  await mcp.connect(transport as Transport);
  return mcp;
};

const textOf = (result: Awaited<ReturnType<Client['callTool']>>) =>
  (result.content as { type: string; text: string }[]).map((part) => part.text).join('\n');

void test('empty token is rejected at construction', () => {
  assert.throws(
    () => createBrainHttpServer({ client: {} as never, token: '' }),
    /token must not be empty/,
  );
});

void test('over HTTP, an authenticated client lists the read-only tools', async () => {
  await withServer(
    () => ({ body: statsBody }),
    async (base) => {
      const mcp = await connect(base, TOKEN);
      try {
        const { tools } = await mcp.listTools();
        assert.deepEqual(tools.map((t) => t.name).sort(), [
          'brain_get_note',
          'brain_search',
          'brain_stats',
        ]);
        for (const tool of tools) assert.equal(tool.annotations?.readOnlyHint, true, tool.name);
      } finally {
        await mcp.close();
      }
    },
  );
});

void test('over HTTP, a tool call returns brain data', async () => {
  await withServer(
    () => ({ body: searchOk() }),
    async (base) => {
      const mcp = await connect(base, TOKEN);
      try {
        const result = await mcp.callTool({
          name: 'brain_search',
          arguments: { query: 'roadmap' },
        });
        assert.match(textOf(result), /status:/);
      } finally {
        await mcp.close();
      }
    },
  );
});

const postMcp = (base: string, authorization?: string, body?: string) =>
  fetch(`${base}${MCP_HTTP_PATH}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(authorization === undefined ? {} : { authorization }),
    },
    body: body ?? JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  });

void test('a request without the bearer token is refused with 401 and reaches no tool', async () => {
  await withServer(
    () => ({ body: statsBody }),
    async (base, api) => {
      const res = await postMcp(base);
      assert.equal(res.status, 401);
      assert.equal(res.headers.get('www-authenticate'), 'Bearer');
      assert.equal(api.requests.length, 0);
    },
  );
});

void test('a wrong bearer token is refused with 401 and reaches no tool', async () => {
  await withServer(
    () => ({ body: statsBody }),
    async (base, api) => {
      const res = await postMcp(base, 'Bearer wrong');
      assert.equal(res.status, 401);
      assert.equal(api.requests.length, 0);
    },
  );
});

void test('the bearer scheme is matched case-insensitively', async () => {
  await withServer(
    () => ({ body: statsBody }),
    async (base) => {
      const res = await postMcp(base, `bearer ${TOKEN}`);
      assert.notEqual(res.status, 401);
    },
  );
});

void test('a malformed JSON body on an authenticated POST is a clean 4xx, not a 500 or hang', async () => {
  await withServer(
    () => ({ body: statsBody }),
    async (base) => {
      const res = await postMcp(base, `Bearer ${TOKEN}`, '{ not json');
      assert.ok(res.status >= 400 && res.status < 500, `expected 4xx, got ${String(res.status)}`);
      await res.text();
    },
  );
});

void test('a non-/mcp path is 404 and a GET is 405', async () => {
  await withServer(
    () => ({ body: statsBody }),
    async (base) => {
      const notThere = await fetch(`${base}/elsewhere`, { method: 'POST' });
      assert.equal(notThere.status, 404);
      const getMcp = await fetch(`${base}${MCP_HTTP_PATH}`, {
        method: 'GET',
        headers: { authorization: `Bearer ${TOKEN}` },
      });
      assert.equal(getMcp.status, 405);
    },
  );
});
