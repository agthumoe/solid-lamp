import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';

import type { BrainApiClient } from '@aetherion/shared';

import { createBrainMcpServer } from './server.ts';

/** The only route the brain MCP HTTP server answers. Everything else is 404. */
export const MCP_HTTP_PATH = '/mcp';

export type BrainHttpDeps = {
  readonly client: BrainApiClient;
  /** Shared secret an MCP client must present as `Authorization: Bearer <token>`. */
  readonly token: string;
};

const unauthorized = (res: ServerResponse): void => {
  res.writeHead(401, { 'content-type': 'application/json', 'www-authenticate': 'Bearer' });
  res.end(JSON.stringify({ error: 'unauthorized' }));
};

const notFound = (res: ServerResponse): void => {
  res.writeHead(404, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: 'not_found' }));
};

/**
 * Constant-time bearer check. The scheme is matched case-insensitively (RFC 7235); only the token
 * itself is compared in constant time. A length mismatch short-circuits (it is not itself secret).
 */
const bearerOk = (header: string | undefined, token: string): boolean => {
  const prefix = 'bearer ';
  if (header === undefined || header.slice(0, prefix.length).toLowerCase() !== prefix) return false;
  const provided = Buffer.from(header.slice(prefix.length));
  const expected = Buffer.from(token);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
};

/**
 * Builds the brain MCP server exposed over MCP Streamable HTTP, for OpenClaw's native MCP client
 * (ADR 0012). Read-only: it serves the same tools as the stdio server ({@link createBrainMcpServer}).
 * Every request must present the bearer token; the caller binds it to a private address. Stateless:
 * a fresh MCP server + transport per request, so there is no cross-request session state to leak.
 */
export const createBrainHttpServer = (deps: BrainHttpDeps): Server => {
  if (deps.token.length === 0) throw new Error('brain MCP HTTP token must not be empty');

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const path = (req.url ?? '').split('?')[0];
    if (path !== MCP_HTTP_PATH) return notFound(res);
    // Only POST: stateless mode serves no GET SSE stream and no DELETE session teardown.
    if (req.method !== 'POST') {
      res.writeHead(405, { 'content-type': 'application/json', allow: 'POST' });
      res.end(JSON.stringify({ error: 'method_not_allowed' }));
      return;
    }
    if (!bearerOk(req.headers.authorization, deps.token)) return unauthorized(res);

    const server = createBrainMcpServer(deps.client);
    // Stateless: no sessionIdGenerator, so each request uses its own transport.
    const transport = new StreamableHTTPServerTransport({});
    res.on('close', () => {
      void transport.close().catch(() => {});
      void server.close().catch(() => {});
    });
    // The SDK transport's optional callbacks are typed `T | undefined`, which does not match
    // `Transport`'s `?:` fields under exactOptionalPropertyTypes; it does implement Transport.
    await server.connect(transport as Transport);
    await transport.handleRequest(req, res);
  };

  const server = createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'internal_error' }));
      } else res.end();
    });
  });
  // Bound slow-client exposure on a long-lived listener; a brain_search tool call can take ~20s.
  server.headersTimeout = 15_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;
  return server;
};
