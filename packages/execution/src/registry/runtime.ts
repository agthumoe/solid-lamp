import type { Result } from '@aetherion/shared';

import type { AgentOutput, AgentTask } from '../contracts/agent-task.ts';
import type { Capability, DataClass, TaskType } from '../contracts/common.ts';
import type { InferenceOutput, InferenceTask } from '../contracts/inference-task.ts';

export type RuntimeKind = 'deterministic' | 'local' | 'agent' | 'external';

export type RuntimeLimits = {
  readonly concurrency: number;
  readonly requestsPerDay?: number | undefined;
  readonly tokensPerDay?: number | undefined;
};

export type RuntimeDescriptor = {
  readonly id: string;
  readonly kind: RuntimeKind;
  readonly enabled: boolean;
  readonly capabilities: readonly Capability[];
  readonly taskTypes: readonly TaskType[];
  // Ignored for on-machine runtimes, which accept every class.
  readonly dataClasses: readonly DataClass[];
  // Task-quality results from the evaluation suite; absent means not evaluated yet.
  readonly evidence: Readonly<Partial<Record<TaskType, 'passed' | 'failed'>>>;
  readonly limits: RuntimeLimits;
  // Lower is preferred within a kind; also the escalation order.
  readonly rank: number;
};

export type RuntimeHealth =
  { readonly status: 'ready' } | { readonly status: 'saturated' } | { readonly status: 'down' };

export const RUNTIME_ERROR_CODES = [
  'TRANSIENT',
  'TIMEOUT',
  'CANCELLED',
  'PROVIDER_LIMIT',
  'AUTH_REQUIRED',
  'INVALID_OUTPUT',
  'FAILED',
] as const;
export type RuntimeError = {
  readonly code: (typeof RUNTIME_ERROR_CODES)[number];
  readonly message: string;
};
export const runtimeError = (code: RuntimeError['code'], message: string): RuntimeError => ({
  code,
  message,
});

export type InferenceRunOptions = {
  readonly signal: AbortSignal;
  readonly deadline: Date;
  readonly maxOutputTokens: number;
  readonly jsonSchema?: Readonly<Record<string, unknown>> | undefined;
};

type RuntimeBase = {
  readonly descriptor: RuntimeDescriptor;
  readonly health: (signal: AbortSignal) => Promise<RuntimeHealth>;
};

export type InferenceRuntime = RuntimeBase & {
  readonly contract: 'inference';
  readonly run: (
    task: InferenceTask,
    options: InferenceRunOptions,
  ) => Promise<Result<InferenceOutput, RuntimeError>>;
};

export type AgentRuntime = RuntimeBase & {
  readonly contract: 'agent';
  readonly run: (
    task: AgentTask,
    options: { readonly signal: AbortSignal },
  ) => Promise<Result<AgentOutput, RuntimeError>>;
};

export type Runtime = InferenceRuntime | AgentRuntime;

export type RuntimeRegistry = {
  readonly get: (id: string) => Runtime | undefined;
  readonly list: () => readonly Runtime[];
};

const KINDS_FOR = {
  inference: ['deterministic', 'local', 'external'],
  agent: ['agent'],
} as const satisfies Record<Runtime['contract'], readonly RuntimeKind[]>;

/** Throws on a wiring mistake: a duplicate ID, or a runtime whose kind contradicts its contract. */
export const createRuntimeRegistry = (runtimes: readonly Runtime[]): RuntimeRegistry => {
  const byId = new Map<string, Runtime>();
  for (const runtime of runtimes) {
    const { id, kind } = runtime.descriptor;
    if (byId.has(id)) throw new Error(`duplicate runtime id: ${id}`);
    if (!(KINDS_FOR[runtime.contract] as readonly RuntimeKind[]).includes(kind))
      throw new Error(`runtime ${id}: kind ${kind} cannot serve ${runtime.contract} tasks`);
    byId.set(id, runtime);
  }
  return { get: (id) => byId.get(id), list: () => [...byId.values()] };
};
