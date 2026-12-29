import { ok, type Result } from '@aetherion/shared';

import type { AgentOutput, AgentTask } from '../contracts/agent-task.ts';
import type { InferenceOutput, InferenceTask } from '../contracts/inference-task.ts';
import { TASK_TYPES } from '../contracts/common.ts';
import type {
  AgentRuntime,
  InferenceRunOptions,
  InferenceRuntime,
  RuntimeDescriptor,
  RuntimeError,
  RuntimeHealth,
} from '../registry/runtime.ts';

export const mockDescriptor = (
  id: string,
  kind: RuntimeDescriptor['kind'],
  extra: Partial<RuntimeDescriptor> = {},
): RuntimeDescriptor => ({
  id,
  kind,
  enabled: true,
  capabilities: kind === 'agent' ? ['text', 'repo_read', 'repo_write'] : ['text', 'json', 'tools'],
  taskTypes: TASK_TYPES,
  dataClasses: ['public', 'approved-code', 'internal'],
  evidence: {},
  limits: { concurrency: 4 },
  rank: 0,
  ...extra,
});

type Reply<T, O> = Result<T, RuntimeError> | ((options: O) => Promise<Result<T, RuntimeError>>);

export const textOutput = (
  text: string,
  extra: Partial<InferenceOutput> = {},
): Result<InferenceOutput, RuntimeError> =>
  ok({ text, toolCalls: [], truncated: false, tokensIn: 10, tokensOut: 5, ...extra });

// Replies are used in order; the last one repeats.
const nextReply = async <T, O>(replies: readonly Reply<T, O>[], call: number, options: O) => {
  const reply = replies[Math.min(call, replies.length - 1)];
  if (!reply) throw new Error('mock runtime has no reply');
  return typeof reply === 'function' ? reply(options) : reply;
};

export const mockInferenceRuntime = (
  descriptor: RuntimeDescriptor,
  replies: readonly Reply<InferenceOutput, InferenceRunOptions>[] = [textOutput('ok')],
  health: RuntimeHealth['status'] = 'ready',
) => {
  const calls: { readonly task: InferenceTask; readonly options: InferenceRunOptions }[] = [];
  const runtime: InferenceRuntime = {
    contract: 'inference',
    descriptor,
    health: () => Promise.resolve({ status: health }),
    run: (task, options) => nextReply(replies, calls.push({ task, options }) - 1, options),
  };
  return { runtime, calls };
};

export const mockAgentRuntime = (
  descriptor: RuntimeDescriptor,
  replies: readonly Reply<AgentOutput, { readonly signal: AbortSignal }>[] = [
    ok({ report: 'done', tokensIn: 100, tokensOut: 20 }),
  ],
) => {
  const calls: AgentTask[] = [];
  const runtime: AgentRuntime = {
    contract: 'agent',
    descriptor,
    health: () => Promise.resolve({ status: 'ready' }),
    run: (task, options) => nextReply(replies, calls.push(task) - 1, options),
  };
  return { runtime, calls };
};
