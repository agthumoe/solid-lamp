import { ok } from '@aetherion/shared';

import type { InferenceTask } from '../contracts/inference-task.ts';
import type { TaskType } from '../contracts/common.ts';
import type { InferenceRuntime } from '../registry/runtime.ts';
import { runtimeError } from '../registry/runtime.ts';

/** Returns the answer text (JSON for object tasks), or undefined when the rule does not apply. */
export type DeterministicHandler = (task: InferenceTask) => string | undefined;

/** Plain code as a runtime. When no rule applies, the task moves on to the next candidate. */
export const createDeterministicRuntime = (
  id: string,
  handlers: Readonly<Partial<Record<TaskType, DeterministicHandler>>>,
): InferenceRuntime => ({
  contract: 'inference',
  descriptor: {
    id,
    kind: 'deterministic',
    enabled: true,
    capabilities: ['text', 'json'],
    taskTypes: Object.keys(handlers) as TaskType[],
    dataClasses: [],
    evidence: {},
    limits: { concurrency: Number.MAX_SAFE_INTEGER },
    rank: 0,
  },
  health: () => Promise.resolve({ status: 'ready' }),
  run: (task) => {
    const text = handlers[task.type]?.(task);
    return Promise.resolve(
      text === undefined
        ? { ok: false, error: runtimeError('FAILED', 'no rule applies') }
        : ok({ text, toolCalls: [], truncated: false, tokensIn: 0, tokensOut: 0 }),
    );
  },
});
