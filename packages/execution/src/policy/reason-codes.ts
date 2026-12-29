// Stable codes: traces, tests and callers depend on them. Add new ones; never reuse a name.

// A rule forbids the runtime. An outage or fallback can never turn one of these into a yes.
export const DENIAL_CODES = [
  'DATA_CLASS_DENIED',
  'EGRESS_DISABLED',
  'WORKSPACE_NOT_APPROVED',
] as const;

// The runtime is not on offer for this request.
export const NOT_OFFERED_CODES = [
  'RUNTIME_DISABLED',
  'EXTERNAL_NOT_REQUESTED',
  'TASK_TYPE_UNSUPPORTED',
  'CAPABILITY_MISSING',
  'EVIDENCE_FAILED',
] as const;

// The runtime could serve the request at another time or with a larger budget.
export const AVAILABILITY_CODES = [
  'RUNTIME_DOWN',
  'GPU_SATURATED',
  'RUNTIME_BUSY',
  'PROVIDER_LIMIT_REACHED',
  'BUDGET_EXCEEDED',
] as const;

export const APPROVAL_CODES = ['APPROVAL_EGRESS', 'APPROVAL_WRITE'] as const;

export const SELECTION_CODES = [
  'DETERMINISTIC_PREFERRED',
  'LOCAL_PREFERRED',
  'AGENT_AUTHORIZED',
  'EXTERNAL_REQUESTED',
  'EVIDENCE_PENDING',
] as const;

export type DenialCode = (typeof DENIAL_CODES)[number];
export type ApprovalCode = (typeof APPROVAL_CODES)[number];
export type RejectionCode =
  | DenialCode
  | (typeof NOT_OFFERED_CODES)[number]
  | (typeof AVAILABILITY_CODES)[number]
  | ApprovalCode;
export type SelectionCode = (typeof SELECTION_CODES)[number];

const isIn =
  <T extends string>(codes: readonly T[]) =>
  (code: string): code is T =>
    (codes as readonly string[]).includes(code);

export const isDenial = isIn(DENIAL_CODES);
export const isApproval = isIn(APPROVAL_CODES);
export const isAvailability = isIn(AVAILABILITY_CODES);
