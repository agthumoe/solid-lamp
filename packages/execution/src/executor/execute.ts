import { createHash } from 'node:crypto';

import { appError, err, ok, type AppError, type Result } from '@aetherion/shared';

import {
  agentTaskSchema,
  type AgentOutput,
  type AgentTask,
  type AgentTaskInput,
} from '../contracts/agent-task.ts';
import {
  inferenceTaskSchema,
  type InferenceOutput,
  type InferenceTask,
  type InferenceTaskInput,
} from '../contracts/inference-task.ts';
import { route, type RuntimeState, type Task } from '../policy/route.ts';
import type {
  AgentRuntime,
  InferenceRuntime,
  RuntimeError,
  RuntimeRegistry,
} from '../registry/runtime.ts';
import { runtimeError } from '../registry/runtime.ts';
import type { AttemptOutcome, AttemptTrace, RoutingTrace, TraceSink } from './trace.ts';
import type { UsageLedger } from './usage.ts';
import { toJsonSchema, validateOutput, type OutputContract } from './validate-output.ts';

const MAX_ATTEMPTS_PER_RUNTIME = 2;
const MAX_ATTEMPTS_PER_TASK = 3;
const RETRY_DELAY_MS = 250;
const HEALTH_TIMEOUT_MS = 3_000;

export type ApprovalRequest = {
  // Binds the approval to this exact task: change anything and it no longer applies.
  readonly taskDigest: string;
  readonly runtimeId: string;
};

export type ExecutorDeps = {
  readonly registry: RuntimeRegistry;
  readonly usage: UsageLedger;
  readonly egressEnabled: boolean;
  // Asks the approval authority; callers cannot declare themselves approved.
  readonly isApproved: (request: ApprovalRequest) => Promise<boolean>;
  readonly isWorkspaceApproved: (workspace: string) => Promise<boolean>;
  readonly trace: TraceSink;
  readonly now?: () => number;
  readonly sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
};

type NotRun =
  | {
      readonly status: 'approval_required';
      readonly taskDigest: string;
      readonly runtimeIds: readonly string[];
    }
  // policy: a rule or missing runtime. insufficient: every permitted runtime fell short.
  // local_unavailable: restricted data must wait until a local runtime is free.
  | {
      readonly status: 'blocked';
      readonly reason: 'policy' | 'insufficient' | 'local_unavailable';
    }
  | { readonly status: 'unavailable' }
  | { readonly status: 'cancelled' }
  | { readonly status: 'failed'; readonly error: RuntimeError };

export type ExecutionOutcome<T> = { readonly trace: RoutingTrace } & (
  { readonly status: 'completed'; readonly runtimeId: string; readonly value: T } | NotRun
);

type RunOutput = { readonly tokensIn: number; readonly tokensOut: number };
type Attempted<T> =
  | { readonly ok: true; readonly value: T; readonly usage: RunOutput }
  | {
      readonly ok: false;
      readonly outcome: Exclude<AttemptOutcome, 'accepted'>;
      readonly error: RuntimeError;
      readonly usage?: RunOutput;
    };

const estimateTokens = (task: Task): number => {
  const text = task.kind === 'agent' ? task.instruction : JSON.stringify(task.messages);
  return Math.ceil(text.length / 4) + 1;
};

const digestOf = (task: Task) => createHash('sha256').update(JSON.stringify(task)).digest('hex');

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });

// Settles when the signal aborts even if the work ignores it, so a stuck runtime cannot hold a task.
const orAborted = <T>(work: Promise<T>, signal: AbortSignal, onAbort: () => T): Promise<T> =>
  new Promise((resolve, reject) => {
    const abort = () => resolve(onAbort());
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });

export const createExecutor = (deps: ExecutorDeps) => {
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? pause;
  const inFlight = new Map<string, number>();
  const running = (id: string) => inFlight.get(id) ?? 0;

  const observe = async (kind: Task['kind'], signal: AbortSignal): Promise<RuntimeState[]> => {
    const runtimes = deps.registry.list().filter(({ contract }) => contract === kind);
    const today = new Date(now());
    const limit = AbortSignal.any([signal, AbortSignal.timeout(HEALTH_TIMEOUT_MS)]);
    const health = await Promise.all(
      runtimes.map(async (runtime) => {
        if (!runtime.descriptor.enabled) return 'down' as const;
        const down = { status: 'down' } as const;
        const probe = runtime.health(limit).catch(() => down);
        return (await orAborted(probe, limit, () => down)).status;
      }),
    );
    // Counters are read after the probes, with no await before the first attempt reserves a slot.
    return runtimes.map(({ descriptor }, index) => {
      const used = deps.usage.today(descriptor.id, today);
      return {
        descriptor,
        health: health[index] ?? 'down',
        inFlight: running(descriptor.id),
        requestsToday: used.requests,
        tokensToday: used.tokens,
      };
    });
  };

  const decide = async (task: Task, taskDigest: string, signal: AbortSignal) => {
    const workspaceApproved =
      task.kind === 'agent' && (await deps.isWorkspaceApproved(task.workspace));
    const decideWith = async (approved: ReadonlySet<string>) =>
      route(task, {
        runtimes: await observe(task.kind, signal),
        egressEnabled: deps.egressEnabled,
        workspaceApproved,
        approved,
        estimatedTokens: estimateTokens(task),
      });
    const decision = await decideWith(new Set());
    if (decision.status !== 'approval_required') return decision;
    const approved = new Set<string>();
    for (const { runtimeId } of decision.approvals)
      if (await deps.isApproved({ taskDigest, runtimeId })) approved.add(runtimeId);
    return approved.size > 0 ? decideWith(approved) : decision;
  };

  const overLimit = (runtimeId: string, estimate: number): boolean => {
    const runtime = deps.registry.get(runtimeId);
    if (!runtime) return true;
    const { concurrency, requestsPerDay, tokensPerDay } = runtime.descriptor.limits;
    const used = deps.usage.today(runtimeId, new Date(now()));
    const active = running(runtimeId);
    return (
      active >= concurrency ||
      (requestsPerDay !== undefined && used.requests + active >= requestsPerDay) ||
      (tokensPerDay !== undefined && used.tokens + estimate > tokensPerDay)
    );
  };

  const run = async <T>(
    task: Task,
    callerSignal: AbortSignal,
    attempt: (
      runtimeId: string,
      options: {
        readonly signal: AbortSignal;
        readonly deadline: Date;
        readonly tokensLeft: number;
      },
    ) => Promise<Attempted<T>>,
  ): Promise<ExecutionOutcome<T>> => {
    const deadline = new Date(now() + task.budget.timeoutMs);
    // Not AbortSignal.timeout: that timer lets the process exit while a runtime hangs.
    const expiry = new AbortController();
    const timer = setTimeout(() => expiry.abort(), task.budget.timeoutMs);
    const signal = AbortSignal.any([callerSignal, expiry.signal]);
    const estimate = estimateTokens(task);
    const taskDigest = digestOf(task);
    const attempts: AttemptTrace[] = [];
    const decision = await decide(task, taskDigest, signal);

    const finish = (
      result: NotRun | { status: 'completed'; runtimeId: string; value: T },
    ): ExecutionOutcome<T> => {
      clearTimeout(timer);
      const trace: RoutingTrace = {
        taskId: task.id,
        taskType: task.type,
        dataClass: task.dataClass,
        decision: decision.status,
        candidates: decision.status === 'selected' ? decision.candidates : [],
        rejected: decision.rejected,
        attempts,
      };
      deps.trace(trace);
      return { ...result, trace };
    };
    const stopped = (): NotRun =>
      callerSignal.aborted
        ? { status: 'cancelled' }
        : { status: 'failed', error: runtimeError('TIMEOUT', 'task deadline expired') };

    if (signal.aborted) return finish(stopped());
    if (decision.status === 'approval_required')
      return finish({
        status: 'approval_required',
        taskDigest,
        runtimeIds: decision.approvals.map(({ runtimeId }) => runtimeId),
      });
    if (decision.status === 'blocked')
      return finish({
        status: 'blocked',
        reason: decision.retryable ? 'local_unavailable' : 'policy',
      });
    if (decision.status === 'unavailable') return finish({ status: 'unavailable' });

    let tokensLeft = task.budget.maxTokens;
    let last: Extract<Attempted<T>, { ok: false }> | undefined;
    for (const { runtimeId } of decision.candidates) {
      const isDeterministic = deps.registry.get(runtimeId)?.descriptor.kind === 'deterministic';
      for (let tries = 1; tries <= MAX_ATTEMPTS_PER_RUNTIME; tries++) {
        if (attempts.length >= MAX_ATTEMPTS_PER_TASK) break;
        // Budget and limits are checked again here: earlier attempts and other tasks used some.
        if (!isDeterministic && estimate > tokensLeft) break;
        if (overLimit(runtimeId, estimate)) break;
        const startedAt = now();
        inFlight.set(runtimeId, running(runtimeId) + 1);
        let result: Attempted<T>;
        try {
          result = await orAborted(
            attempt(runtimeId, { signal, deadline, tokensLeft }).catch((): Attempted<T> => ({
              ok: false,
              outcome: 'FAILED',
              error: runtimeError('FAILED', 'runtime threw unexpectedly'),
            })),
            signal,
            (): Attempted<T> => {
              const code = callerSignal.aborted ? 'CANCELLED' : 'TIMEOUT';
              return { ok: false, outcome: code, error: runtimeError(code, 'attempt stopped') };
            },
          );
          // A failed attempt that reports no usage is charged its input: never under-count.
          const usage = result.usage ?? { tokensIn: isDeterministic ? 0 : estimate, tokensOut: 0 };
          const entry = {
            runtimeId,
            outcome: result.ok ? ('accepted' as const) : result.outcome,
            durationMs: now() - startedAt,
            tokensIn: usage.tokensIn,
            tokensOut: usage.tokensOut,
          };
          attempts.push(entry);
          tokensLeft -= usage.tokensIn + usage.tokensOut;
          await deps.usage.record({ ...entry, at: new Date(now()).toISOString(), taskId: task.id });
        } finally {
          inFlight.set(runtimeId, running(runtimeId) - 1);
        }
        if (result.ok) return finish({ status: 'completed', runtimeId, value: result.value });
        last = result;
        if (signal.aborted) return finish(stopped());
        // An agent may already have changed files, so its run is never repeated or handed over.
        if (task.kind === 'agent') return finish({ status: 'failed', error: result.error });
        // A provider's own limit or login problem ends the task; it is not a reason to go elsewhere.
        if (result.outcome === 'PROVIDER_LIMIT' || result.outcome === 'AUTH_REQUIRED')
          return finish({ status: 'failed', error: result.error });
        if (result.outcome !== 'TRANSIENT') break;
        if (tries < MAX_ATTEMPTS_PER_RUNTIME) await sleep(RETRY_DELAY_MS, signal);
        if (signal.aborted) return finish(stopped());
      }
    }
    if (last?.outcome === 'schema_failed' || last?.outcome === 'quality_failed')
      return finish({ status: 'blocked', reason: 'insufficient' });
    return finish(last ? { status: 'failed', error: last.error } : { status: 'unavailable' });
  };

  const invalid = (what: string) => err(appError('VALIDATION_FAILED', `invalid ${what} task`));

  const runInference = async <T>(
    input: InferenceTaskInput,
    options: { readonly signal: AbortSignal },
    check: (output: InferenceOutput) => ReturnType<typeof validateOutput<T>>,
    jsonSchema?: Record<string, unknown>,
  ): Promise<Result<ExecutionOutcome<T>, AppError<'VALIDATION_FAILED'>>> => {
    const parsed = inferenceTaskSchema.safeParse(input);
    if (!parsed.success) return invalid('inference');
    const needs = new Set(parsed.data.requires);
    if (jsonSchema) needs.add('json');
    if (parsed.data.tools?.length) needs.add('tools');
    if (parsed.data.messages.some(({ images }) => images?.length)) needs.add('vision');
    const task: InferenceTask = { ...parsed.data, requires: [...needs] };
    const estimate = estimateTokens(task);
    return ok(
      await run<T>(task, options.signal, async (id, { signal, deadline, tokensLeft }) => {
        const runtime = deps.registry.get(id) as InferenceRuntime;
        const result = await runtime.run(task, {
          signal,
          deadline,
          maxOutputTokens: Math.max(1, tokensLeft - estimate),
          jsonSchema,
        });
        if (!result.ok) return { ok: false, outcome: result.error.code, error: result.error };
        const checked = check(result.value);
        return checked.ok
          ? { ok: true, value: checked.value, usage: result.value }
          : {
              ok: false,
              outcome: checked.outcome,
              error: runtimeError('INVALID_OUTPUT', 'output did not meet its contract'),
              usage: result.value,
            };
      }),
    );
  };

  return {
    /** Text output. Anything needing a guarantee about the shape uses `generateObject`. */
    generateText: (input: InferenceTaskInput, options: { readonly signal: AbortSignal }) =>
      runInference<InferenceOutput>(input, options, (output) =>
        output.truncated || (output.text.trim() === '' && output.toolCalls.length === 0)
          ? { ok: false, outcome: 'quality_failed' }
          : { ok: true, value: output },
      ),

    generateObject: <T>(
      input: InferenceTaskInput,
      contract: OutputContract<T>,
      options: { readonly signal: AbortSignal },
    ) =>
      runInference<T>(
        input,
        options,
        (output) => validateOutput(output, contract),
        toJsonSchema(contract.schema),
      ),

    runAgent: async (
      input: AgentTaskInput,
      options: { readonly signal: AbortSignal },
    ): Promise<Result<ExecutionOutcome<AgentOutput>, AppError<'VALIDATION_FAILED'>>> => {
      const parsed = agentTaskSchema.safeParse(input);
      if (!parsed.success) return invalid('agent');
      const task: AgentTask = parsed.data;
      const needed = task.mode === 'read-only' ? ('repo_read' as const) : ('repo_write' as const);
      const complete = { ...task, requires: [...new Set([...task.requires, needed])] };
      return ok(
        await run<AgentOutput>(complete, options.signal, async (id, { signal }) => {
          const runtime = deps.registry.get(id) as AgentRuntime;
          const result = await runtime.run(complete, { signal });
          return result.ok
            ? { ok: true, value: result.value, usage: result.value }
            : { ok: false, outcome: result.error.code, error: result.error };
        }),
      );
    },
  };
};

export type Executor = ReturnType<typeof createExecutor>;
