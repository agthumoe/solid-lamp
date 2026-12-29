import { join } from 'node:path';

import {
  buildRegistry,
  createExecutor,
  createLogTraceSink,
  createMemoryLedger,
  loadRuntimesConfig,
} from '@aetherion/execution';
import { createInferenceClient } from '@aetherion/llm';
import { createLogger } from '@aetherion/shared';

import { loadConfig } from './config.ts';
import { createPaperclipClient } from './paperclip-client.ts';
import { runHeartbeat } from './run-heartbeat.ts';

// Started by Paperclip's process adapter for one wake: take one task, report, exit.
const config = loadConfig(process.env);
const runtimes = await loadRuntimesConfig(
  join(import.meta.dirname, '../../../config/runtimes.yaml'),
);
if (!config.ok || !runtimes.ok) {
  if (!config.ok) console.error(config.error.message);
  if (!runtimes.ok) console.error(runtimes.error.message);
  process.exit(1);
}
const env = config.value;
const logger = createLogger({ service: 'paperclip-worker' });
const stop = new AbortController();
process.once('SIGTERM', () => stop.abort());
process.once('SIGINT', () => stop.abort());

const executor = createExecutor({
  // Local models only, whatever runtimes.yaml enables: cloud agents run through Paperclip's own
  // adapters, never through this worker.
  registry: buildRegistry(
    { ...runtimes.value, agents: [], external: [] },
    {
      client: createInferenceClient({
        baseUrl: env.AETHERION_INFERENCE_URL,
        secret: env.AETHERION_INFERENCE_SECRET,
      }),
      env: {},
    },
  ),
  usage: createMemoryLedger(),
  egressEnabled: false,
  isApproved: () => Promise.resolve(false),
  isWorkspaceApproved: () => Promise.resolve(false),
  trace: createLogTraceSink(logger),
});
const outcome = await runHeartbeat({
  paperclip: createPaperclipClient({
    baseUrl: env.PAPERCLIP_API_URL,
    token: env.PAPERCLIP_API_KEY,
    agentId: env.PAPERCLIP_AGENT_ID,
    companyId: env.PAPERCLIP_COMPANY_ID,
    runId: env.PAPERCLIP_RUN_ID,
    onRefused: (status) => {
      logger.warn({ event: 'paperclip.refused', outcome: 'failed', count: status });
    },
  }),
  executor,
  runId: env.PAPERCLIP_RUN_ID,
  agentId: env.PAPERCLIP_AGENT_ID,
  instructions: env.AETHERION_AGENT_INSTRUCTIONS,
  dataClasses: env.AETHERION_DATA_CLASSES,
  signal: stop.signal,
});
logger.info({
  event: `heartbeat.${outcome}`,
  outcome: outcome === 'paperclip_failed' ? 'failed' : 'complete',
});
process.exitCode = outcome === 'paperclip_failed' || outcome === 'cancelled' ? 1 : 0;
