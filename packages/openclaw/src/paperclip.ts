import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { appError, err, isPrivateHttpUrl, ok, type Result } from '@aetherion/shared';
import { z } from 'zod';

import { taskStatusSchema, type DelegatedTask, type TaskState } from './contracts.ts';
import type { GatewayError, TaskDelegationPort } from './ports.ts';

/**
 * Schema block names Paperclip registers from `apps/paperclip-worker/src/task-contract.ts`. They
 * are declared here (not imported) because a package must not depend on an app; the literals are
 * asserted in the tests so the two stay in step.
 */
const TASK_SCHEMA = 'aetherion-task';
const RESULT_SCHEMA = 'aetherion-result';
const SCHEMA_VERSION = 1;

export const PAPERCLIP_SCHEMA = {
  task: TASK_SCHEMA,
  result: RESULT_SCHEMA,
  version: SCHEMA_VERSION,
};

// Response shapes kept loose: only the fields we read are asserted, so an extra field from a newer
// Paperclip does not break parsing. The create-response `id` and the comments shape are the two
// pieces still to confirm against the pinned live instance (see the gateway spec's open items).
const createdIssueSchema = z.looseObject({ id: z.string().min(1) });
const issueReadSchema = z.looseObject({ status: z.string().min(1) });
const blockSchema = z.looseObject({ schema: z.string(), version: z.number(), data: z.unknown() });
const commentSchema = z.looseObject({ blocks: z.array(blockSchema).nullish() });
const commentsSchema = z.union([
  z.array(commentSchema),
  z.looseObject({ items: z.array(commentSchema) }).transform((o) => o.items),
  z.looseObject({ comments: z.array(commentSchema) }).transform((o) => o.comments),
  z.looseObject({ data: z.array(commentSchema) }).transform((o) => o.data),
]);
const resultDataSchema = z.looseObject({ answer: z.string().min(1) });

/** One submitted task's link between the gateway's ids and the Paperclip issue. */
export type SubmissionRecord = {
  readonly idempotencyKey: string;
  readonly correlationId: string;
  readonly issueId: string;
};

/**
 * Remembers submitted tasks so a retry does not create a second issue and a status read can find
 * the issue later. The default is in-memory; inject {@link createFileCorrelationStore} (or another
 * durable store) so dedupe and status survive a process restart.
 */
export type CorrelationStore = {
  readonly byKey: (idempotencyKey: string) => SubmissionRecord | undefined;
  readonly byCorrelation: (correlationId: string) => SubmissionRecord | undefined;
  readonly put: (record: SubmissionRecord) => void;
};

const indexRecords = (records: Iterable<SubmissionRecord>) => {
  const keys = new Map<string, SubmissionRecord>();
  const correlations = new Map<string, SubmissionRecord>();
  const add = (record: SubmissionRecord) => {
    keys.set(record.idempotencyKey, record);
    correlations.set(record.correlationId, record);
  };
  for (const record of records) add(record);
  return { keys, correlations, add };
};

const storeFrom = (
  records: Iterable<SubmissionRecord>,
  persist?: (record: SubmissionRecord) => void,
): CorrelationStore => {
  const { keys, correlations, add } = indexRecords(records);
  return {
    byKey: (idempotencyKey) => keys.get(idempotencyKey),
    byCorrelation: (correlationId) => correlations.get(correlationId),
    put: (record) => {
      add(record);
      persist?.(record);
    },
  };
};

const memoryStore = (): CorrelationStore => storeFrom([]);

const submissionRecordSchema = z.strictObject({
  idempotencyKey: z.string().min(1),
  correlationId: z.string().min(1),
  issueId: z.string().min(1),
});

/**
 * Durable {@link CorrelationStore} backed by an append-only JSON-lines file (no new dependency).
 * Loads prior records on construction so dedupe and status reads survive a restart; each `put`
 * appends one line. Meant for a single OpenClaw instance; for multi-writer durability look the
 * issue up in Paperclip by correlation id instead.
 */
export const createFileCorrelationStore = (filePath: string): CorrelationStore => {
  const loaded: SubmissionRecord[] = [];
  if (existsSync(filePath))
    for (const line of readFileSync(filePath, 'utf8').split('\n')) {
      if (line.trim() === '') continue;
      // Skip a corrupt or partial line (e.g. a write cut short by a crash — the very case this
      // store must survive) rather than throwing at startup. JSON.parse throws, so it is guarded.
      let value: unknown;
      try {
        value = JSON.parse(line);
      } catch {
        continue;
      }
      const parsed = submissionRecordSchema.safeParse(value);
      if (parsed.success) loaded.push(parsed.data);
    }
  else mkdirSync(dirname(filePath), { recursive: true });
  return storeFrom(loaded, (record) => appendFileSync(filePath, `${JSON.stringify(record)}\n`));
};

export type PaperclipDelegationOptions = {
  /** Paperclip base URL. Must be loopback or Tailscale; a public URL is refused at construction. */
  readonly baseUrl: string;
  readonly token: string;
  readonly companyId: string;
  /** Set for agent-authenticated runs; adds the `X-Paperclip-Run-Id` header. */
  readonly runId?: string;
  readonly fetch?: typeof globalThis.fetch;
  readonly store?: CorrelationStore;
  /** Extra attempts on a transient failure (network error / timeout / 5xx). Default 2. */
  readonly maxRetries?: number;
  readonly retryDelayMs?: number;
  readonly timeoutMs?: number;
};

const DEFAULTS = { maxRetries: 2, retryDelayMs: 250, timeoutMs: 15_000 } as const;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const enc = encodeURIComponent;

const toState = (status: string): { readonly state: TaskState; readonly reason?: string } => {
  switch (status) {
    case 'backlog':
    case 'todo':
      return { state: 'submitted' };
    case 'in_progress':
      return { state: 'in_progress' };
    case 'in_review':
      // Paused pending a reviewer/approver: surfaced to the owner as an approval request
      // (the gateway routes a blocked reason matching /approval/ to `approval_request`).
      return { state: 'blocked', reason: 'Awaiting review/approval in Paperclip.' };
    case 'blocked':
      return { state: 'blocked', reason: 'Blocked by an unresolved dependency in Paperclip.' };
    case 'done':
      return { state: 'completed' };
    case 'cancelled':
      return { state: 'cancelled', reason: 'Task was cancelled in Paperclip.' };
    // Paperclip's pinned status vocabulary has no failure value (backlog/todo/in_progress/
    // in_review/blocked/done/cancelled), so this adapter never emits the terminal `failed` state;
    // it is reserved for the gateway and a future poller. Re-check when the live version is pinned.
    default:
      // Slice the echoed status so `reason` can never exceed taskStatusSchema's max(500) and throw.
      return {
        state: 'blocked',
        reason: `Unrecognized Paperclip status: ${status.slice(0, 120)}.`,
      };
  }
};

/**
 * Real `TaskDelegationPort` backed by Paperclip's REST API (ADR 0010/0012). OpenClaw submits an
 * organizational task and reads its status/result; Paperclip owns assignment and execution. Submit
 * is idempotent on the task's idempotency key so a retry creates exactly one issue.
 */
export const createPaperclipDelegation = (
  options: PaperclipDelegationOptions,
): TaskDelegationPort => {
  if (!isPrivateHttpUrl(options.baseUrl))
    throw new Error('Paperclip base URL must be loopback or Tailscale');
  const doFetch = options.fetch ?? globalThis.fetch;
  const store = options.store ?? memoryStore();
  const maxRetries = options.maxRetries ?? DEFAULTS.maxRetries;
  const retryDelayMs = options.retryDelayMs ?? DEFAULTS.retryDelayMs;
  const timeoutMs = options.timeoutMs ?? DEFAULTS.timeoutMs;

  const headers = (): Record<string, string> => {
    const base: Record<string, string> = {
      authorization: `Bearer ${options.token}`,
      'content-type': 'application/json',
    };
    return options.runId === undefined ? base : { ...base, 'x-paperclip-run-id': options.runId };
  };

  const request = async <T>(
    method: string,
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
  ): Promise<Result<T, GatewayError>> => {
    let transient: GatewayError = appError('UNAVAILABLE', 'Paperclip could not be reached');
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      if (attempt > 0 && retryDelayMs > 0) await sleep(retryDelayMs * attempt);
      let response: Response;
      try {
        response = await doFetch(`${options.baseUrl}/api${path}`, {
          method,
          headers: headers(),
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        transient = appError('UNAVAILABLE', 'Paperclip could not be reached');
        continue;
      }
      if (response.status === 409) return err(appError('CONFLICT', 'task is held by another run'));
      // 5xx and 429 (rate limit) are transient and retried; other 4xx are not.
      if (response.status >= 500 || response.status === 429) {
        transient = appError('UNAVAILABLE', `Paperclip answered ${String(response.status)}`);
        continue;
      }
      if (response.status === 400 || response.status === 422)
        return err(
          appError(
            'VALIDATION_FAILED',
            `Paperclip rejected the request (${String(response.status)})`,
          ),
        );
      if (!response.ok)
        return err(appError('FORBIDDEN', `Paperclip answered ${String(response.status)}`));
      let json: unknown;
      try {
        json = await response.json();
      } catch {
        return err(appError('UNAVAILABLE', 'Paperclip sent an unreadable reply'));
      }
      const parsed = schema.safeParse(json);
      return parsed.success
        ? ok(parsed.data)
        : err(appError('UNAVAILABLE', 'Paperclip sent an unexpected reply'));
    }
    return err(transient);
  };

  const readResult = async (issueId: string): Promise<Result<string, GatewayError>> => {
    const comments = await request('GET', `/issues/${enc(issueId)}/comments`, commentsSchema);
    if (!comments.ok) return comments;
    for (const comment of [...comments.value].reverse()) {
      for (const block of comment.blocks ?? []) {
        if (block.schema !== RESULT_SCHEMA) continue;
        const data = resultDataSchema.safeParse(block.data);
        if (data.success) return ok(data.data.answer.slice(0, 60_000));
      }
    }
    return ok('Task completed.');
  };

  return {
    submit: async (task: DelegatedTask) => {
      // Idempotent and restart-safe: a repeat key returns the first correlation id, no second POST.
      const seen = store.byKey(task.idempotencyKey);
      if (seen !== undefined) return ok({ correlationId: seen.correlationId });
      const created = await request(
        'POST',
        `/companies/${enc(options.companyId)}/issues`,
        createdIssueSchema,
        {
          title: task.title,
          description: task.description,
          idempotencyKey: task.idempotencyKey,
          schemaBlocks: [
            {
              schema: TASK_SCHEMA,
              version: SCHEMA_VERSION,
              data: { type: task.type, dataClass: task.dataClass, acceptance: task.acceptance },
            },
          ],
        },
      );
      if (!created.ok) return created;
      store.put({
        idempotencyKey: task.idempotencyKey,
        correlationId: task.correlationId,
        issueId: created.value.id,
      });
      return ok({ correlationId: task.correlationId });
    },

    status: async (correlationId: string) => {
      const record = store.byCorrelation(correlationId);
      if (record === undefined) return err(appError('CONFLICT', 'unknown correlation id'));
      const issueId = record.issueId;
      const read = await request('GET', `/issues/${enc(issueId)}`, issueReadSchema);
      if (!read.ok) return read;
      const mapped = toState(read.value.status);
      if (mapped.state !== 'completed')
        return ok(
          taskStatusSchema.parse({
            correlationId,
            state: mapped.state,
            ...(mapped.reason === undefined ? {} : { reason: mapped.reason }),
          }),
        );
      const result = await readResult(issueId);
      if (!result.ok) return result;
      return ok(
        taskStatusSchema.parse({ correlationId, state: 'completed', result: result.value }),
      );
    },
  };
};
