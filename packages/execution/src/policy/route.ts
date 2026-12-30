import type { AgentTask } from '../contracts/agent-task.ts';
import type { InferenceTask } from '../contracts/inference-task.ts';
import type { RuntimeDescriptor, RuntimeHealth, RuntimeKind } from '../registry/runtime.ts';
import {
  isApproval,
  isAvailability,
  isDenial,
  type ApprovalCode,
  type RejectionCode,
  type SelectionCode,
} from './reason-codes.ts';

export type Task = InferenceTask | AgentTask;

/** Everything the policy may look at besides the task. Collected before the decision. */
export type RuntimeState = {
  readonly descriptor: RuntimeDescriptor;
  readonly health: RuntimeHealth['status'];
  readonly inFlight: number;
  readonly requestsToday: number;
  readonly tokensToday: number;
};

export type PolicyContext = {
  readonly runtimes: readonly RuntimeState[];
  // Master switch for anything that sends data off this machine.
  readonly egressEnabled: boolean;
  readonly workspaceApproved: boolean;
  // Runtimes the owner approved for exactly this task.
  readonly approved: ReadonlySet<string>;
  readonly estimatedTokens: number;
};

export type Rejection = {
  readonly runtimeId: string;
  readonly reasons: readonly RejectionCode[];
};
export type Candidate = { readonly runtimeId: string; readonly reasons: readonly SelectionCode[] };

export type RoutingDecision = { readonly rejected: readonly Rejection[] } & (
  | { readonly status: 'selected'; readonly candidates: readonly [Candidate, ...Candidate[]] }
  | {
      readonly status: 'approval_required';
      readonly approvals: readonly {
        readonly runtimeId: string;
        readonly reasons: readonly ApprovalCode[];
      }[];
    }
  // `retryable`: a permitted runtime was only busy, down or over a limit.
  | { readonly status: 'blocked'; readonly retryable: boolean }
  | { readonly status: 'unavailable' }
);

const KIND_ORDER: Record<RuntimeKind, number> = {
  deterministic: 0,
  local: 1,
  agent: 2,
  external: 3,
};
const SELECTED_BECAUSE: Record<RuntimeKind, SelectionCode> = {
  deterministic: 'DETERMINISTIC_PREFERRED',
  local: 'LOCAL_PREFERRED',
  agent: 'AGENT_AUTHORIZED',
  external: 'EXTERNAL_REQUESTED',
};

// A request that names an external API gets that runtime or nothing: a paid API is never a
// fallback or an escalation target, and naming one is never a silent hint.
const serves = (task: Task, { id, kind }: RuntimeDescriptor) => {
  if (task.kind === 'agent') return kind === 'agent';
  return task.externalRuntimeId === undefined ? kind !== 'agent' : task.externalRuntimeId === id;
};
const isOffMachine = (kind: RuntimeKind) => kind === 'agent' || kind === 'external';

const egressReasons = (
  task: Task,
  runtime: RuntimeDescriptor,
  context: PolicyContext,
): RejectionCode[] => {
  if (!isOffMachine(runtime.kind)) return [];
  const reasons: RejectionCode[] = [];
  if (!context.egressEnabled) reasons.push('EGRESS_DISABLED');
  // `private` is checked by name so that a config listing it by mistake still cannot allow it.
  if (task.dataClass === 'private' || !runtime.dataClasses.includes(task.dataClass))
    reasons.push('DATA_CLASS_DENIED');
  // Approved code goes to coding agents only.
  else if (task.dataClass === 'approved-code' && runtime.kind !== 'agent')
    reasons.push('DATA_CLASS_DENIED');
  if (context.approved.has(runtime.id)) return reasons;
  if (task.dataClass === 'internal') reasons.push('APPROVAL_EGRESS');
  if (task.kind === 'agent' && task.mode === 'workspace-write') reasons.push('APPROVAL_WRITE');
  return reasons;
};

const rejectionReasons = (
  task: Task,
  state: RuntimeState,
  context: PolicyContext,
): RejectionCode[] => {
  const { descriptor: runtime } = state;
  const { limits } = runtime;
  const reasons = egressReasons(task, runtime, context);
  const add = (when: boolean, code: RejectionCode) => {
    if (when) reasons.push(code);
  };
  add(task.kind === 'agent' && !context.workspaceApproved, 'WORKSPACE_NOT_APPROVED');
  add(!runtime.enabled, 'RUNTIME_DISABLED');
  add(
    runtime.kind === 'external' &&
      (task.kind !== 'inference' || task.externalRuntimeId !== runtime.id),
    'EXTERNAL_NOT_REQUESTED',
  );
  add(!runtime.taskTypes.includes(task.type), 'TASK_TYPE_UNSUPPORTED');
  add(
    task.requires.some((capability) => !runtime.capabilities.includes(capability)),
    'CAPABILITY_MISSING',
  );
  add(runtime.evidence[task.type] === 'failed', 'EVIDENCE_FAILED');
  add(state.health === 'down', 'RUNTIME_DOWN');
  add(state.health === 'saturated', runtime.kind === 'local' ? 'GPU_SATURATED' : 'RUNTIME_BUSY');
  add(state.inFlight >= limits.concurrency, 'RUNTIME_BUSY');
  add(
    (limits.requestsPerDay !== undefined &&
      state.requestsToday + state.inFlight >= limits.requestsPerDay) ||
      (limits.tokensPerDay !== undefined &&
        state.tokensToday + context.estimatedTokens > limits.tokensPerDay),
    'PROVIDER_LIMIT_REACHED',
  );
  // Deterministic handlers use no tokens.
  add(
    runtime.kind !== 'deterministic' && context.estimatedTokens > task.budget.maxTokens,
    'BUDGET_EXCEEDED',
  );
  return [...new Set(reasons)];
};

// High complexity starts at the strongest local runtime; everything else starts at the cheapest.
const compare = (task: Task) => (a: RuntimeDescriptor, b: RuntimeDescriptor) =>
  KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
  (task.complexity === 'high' ? b.rank - a.rank : a.rank - b.rank) ||
  a.id.localeCompare(b.id);

/**
 * Pure and deterministic: the same task and state always give the same decision. The candidate
 * list is the complete set execution may use; nothing outside it can be reached later.
 */
export const route = (task: Task, context: PolicyContext): RoutingDecision => {
  const considered = context.runtimes
    .filter(({ descriptor }) => serves(task, descriptor))
    .map((state) => ({ state, reasons: rejectionReasons(task, state, context) }));
  const rejected = considered
    .filter(({ reasons }) => reasons.length > 0)
    .map(({ state, reasons }) => ({ runtimeId: state.descriptor.id, reasons }));

  const [first, ...rest] = considered
    .filter(({ reasons }) => reasons.length === 0)
    .map(({ state }) => state.descriptor)
    .sort(compare(task))
    .map((runtime): Candidate => ({
      runtimeId: runtime.id,
      reasons: [
        SELECTED_BECAUSE[runtime.kind],
        ...(runtime.kind !== 'deterministic' && runtime.evidence[task.type] === undefined
          ? (['EVIDENCE_PENDING'] as const)
          : []),
      ],
    }));
  if (first) return { status: 'selected', candidates: [first, ...rest], rejected };

  // Ask only when approval is the single thing missing, so an approval is never wasted.
  const approvals = rejected
    .filter(({ reasons }) => reasons.every(isApproval))
    .map(({ runtimeId, reasons }) => ({ runtimeId, reasons: reasons.filter(isApproval) }));
  if (approvals.length > 0) return { status: 'approval_required', approvals, rejected };
  const retryable = rejected.some(({ reasons }) => reasons.every(isAvailability));
  // An API nobody asked for says nothing about why this request cannot run.
  const denied = rejected.some(
    ({ reasons }) => reasons.some(isDenial) && !reasons.includes('EXTERNAL_NOT_REQUESTED'),
  );
  // Restricted data always ends as blocked, so no caller mistakes it for a reason to go elsewhere.
  return denied || !retryable || task.dataClass === 'private'
    ? { status: 'blocked', retryable, rejected }
    : { status: 'unavailable', rejected };
};
