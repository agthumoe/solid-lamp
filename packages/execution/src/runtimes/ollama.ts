import type { GenerationRole, InferenceClient, InferenceErrorCode } from '@aetherion/llm';
import { err, ok } from '@aetherion/shared';

import type { InferenceRuntime, RuntimeDescriptor, RuntimeError } from '../registry/runtime.ts';
import { runtimeError } from '../registry/runtime.ts';

const CODE: Record<InferenceErrorCode, RuntimeError['code']> = {
  QUEUE_FULL: 'TRANSIENT',
  DEADLINE_EXPIRED: 'TIMEOUT',
  CANCELLED: 'CANCELLED',
  INFERENCE_UNAVAILABLE: 'TRANSIENT',
  MODEL_NOT_LOADED: 'FAILED',
  INVALID_RESPONSE: 'INVALID_OUTPUT',
  PROFILE_UNAVAILABLE: 'FAILED',
};

export type OllamaRuntimeOptions = {
  readonly client: Pick<InferenceClient, 'generate' | 'ready'>;
  readonly descriptor: RuntimeDescriptor;
  readonly role: GenerationRole;
  readonly think: boolean;
  // Queued gate jobs at which this runtime reports itself saturated.
  readonly maxQueued: number;
};

/** Local models, only through the inference process: its LlmGate schedules every call. */
export const createOllamaRuntime = (options: OllamaRuntimeOptions): InferenceRuntime => ({
  contract: 'inference',
  descriptor: options.descriptor,
  health: async (signal) => {
    const ready = await options.client.ready(signal);
    if (!ready.ok || ready.value.status !== 'ready') return { status: 'down' };
    const { interactive, background } = ready.value.gate.queued;
    return { status: interactive + background >= options.maxQueued ? 'saturated' : 'ready' };
  },
  run: async (task, { signal, deadline, maxOutputTokens, jsonSchema }) => {
    const result = await options.client.generate(
      {
        role: options.role,
        messages: task.messages,
        think: options.think,
        maxTokens: Math.min(maxOutputTokens, 32_768),
        ...(task.tools ? { tools: task.tools } : {}),
        ...(jsonSchema ? { format: jsonSchema } : {}),
      },
      { priority: task.priority, deadline, signal, runId: task.id },
    );
    if (!result.ok) return err(runtimeError(CODE[result.error.code], result.error.message));
    const { text, done } = result.value;
    return ok({
      text,
      toolCalls: done.toolCalls,
      truncated: done.finishReason === 'length',
      tokensIn: done.tokensIn,
      tokensOut: done.tokensOut,
    });
  },
});
