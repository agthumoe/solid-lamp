// Brain MCP server over Streamable HTTP (`pnpm dev:mcp-brain-http`), for OpenClaw's native MCP
// client (ADR 0012). Read-only, bearer-authenticated, bound to a private address. Unlike the stdio
// server, the trust boundary is the network, so a token is required and the bind host is checked.
import {
  createBrainApiClient,
  createLogger,
  isPrivateHost,
  loadBrainClientConfig,
} from '@aetherion/shared';
import { z } from 'zod';

import { createBrainHttpServer } from './http.ts';

const httpEnvSchema = z.object({
  AETHERION_MCP_HTTP_HOST: z
    .string()
    .refine(isPrivateHost, 'must be loopback or Tailscale')
    .default('127.0.0.1'),
  AETHERION_MCP_HTTP_PORT: z.coerce.number().int().min(1).max(65_535).default(4010),
  // A real shared secret; errors name the key only, never its value.
  AETHERION_MCP_HTTP_TOKEN: z.string().min(32).max(256),
});

const config = loadBrainClientConfig(process.env);
if (!config.ok) {
  process.stderr.write(`${config.error.message}\n`);
  process.exit(1);
}
const http = httpEnvSchema.safeParse(process.env);
if (!http.success) {
  const keys = [...new Set(http.error.issues.map((issue) => issue.path.join('.')))];
  process.stderr.write(`invalid environment: ${keys.join(', ')}\n`);
  process.exit(1);
}

const logger = createLogger(
  { service: 'mcp', component: 'brain-http' },
  process.stdout,
  config.value.logLevel,
);
const server = createBrainHttpServer({
  client: createBrainApiClient({
    baseUrl: config.value.apiUrl,
    serviceKey: config.value.serviceKey,
  }),
  token: http.data.AETHERION_MCP_HTTP_TOKEN,
});

const shutdown = () => {
  server.close(() => process.exit(0));
};
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);

server.on('error', (error: NodeJS.ErrnoException) => {
  logger.error({ event: 'process.listening', outcome: 'failed', errorCode: error.code });
  process.exit(1);
});

server.listen(http.data.AETHERION_MCP_HTTP_PORT, http.data.AETHERION_MCP_HTTP_HOST, () => {
  logger.info({ event: 'process.listening', outcome: 'complete' });
});
