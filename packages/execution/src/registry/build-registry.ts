import type { InferenceClient } from '@aetherion/llm';

import { claudeCodeCli, codexCli, geminiCli } from '../runtimes/agent-clis.ts';
import { createAgentRuntime } from '../runtimes/agent.ts';
import { createExternalApiRuntime } from '../runtimes/external-api.ts';
import { createOllamaRuntime } from '../runtimes/ollama.ts';
import { runProcess, type ProcessRunner } from '../runtimes/run-process.ts';
import {
  createRuntimeRegistry,
  type InferenceRuntime,
  type RuntimeDescriptor,
  type RuntimeKind,
  type RuntimeRegistry,
} from './runtime.ts';
import type { RuntimesConfig } from './runtimes-config.ts';

const CLIS = { 'claude-code': claudeCodeCli, codex: codexCli, gemini: geminiCli } as const;

type Entry =
  | RuntimesConfig['local'][number]
  | RuntimesConfig['agents'][number]
  | RuntimesConfig['external'][number];

const describe = (kind: RuntimeKind, entry: Entry): RuntimeDescriptor => ({
  id: entry.id,
  kind,
  enabled: entry.enabled,
  rank: entry.rank,
  capabilities: entry.capabilities,
  taskTypes: entry.task_types,
  dataClasses: 'data_classes' in entry ? entry.data_classes : [],
  evidence: entry.evidence,
  limits: {
    concurrency: entry.limits.concurrency,
    requestsPerDay: entry.limits.requests_per_day,
    tokensPerDay: entry.limits.tokens_per_day,
  },
});

export type RegistryDeps = {
  readonly client: Pick<InferenceClient, 'generate' | 'ready'>;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly deterministic?: readonly InferenceRuntime[];
  readonly runner?: ProcessRunner;
};

/** Turns validated config into runtimes. Throws when an enabled external API has no key set. */
export const buildRegistry = (config: RuntimesConfig, deps: RegistryDeps): RuntimeRegistry =>
  createRuntimeRegistry([
    ...(deps.deterministic ?? []),
    ...config.local.map((entry) =>
      createOllamaRuntime({
        client: deps.client,
        descriptor: describe('local', entry),
        role: entry.role,
        think: entry.think,
        maxQueued: entry.max_queued,
      }),
    ),
    ...config.agents.map((entry) =>
      createAgentRuntime({
        descriptor: describe('agent', entry),
        cli: CLIS[entry.cli],
        runner: deps.runner ?? runProcess,
        home: entry.home ?? '/nonexistent', // only reachable while disabled
        path: deps.env.PATH ?? '/usr/bin:/bin',
      }),
    ),
    ...config.external.map((entry) => {
      const apiKey = deps.env[entry.key_env];
      if (entry.enabled && !apiKey)
        throw new Error(`runtime ${entry.id}: ${entry.key_env} is not set`);
      return createExternalApiRuntime({
        descriptor: describe('external', entry),
        baseUrl: entry.base_url,
        model: entry.model,
        apiKey: apiKey ?? '',
      });
    }),
  ]);
