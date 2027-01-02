import { appError, err, ok, type Result } from '@aetherion/shared';

import {
  delegatedTaskSchema,
  gatewayRequestSchema,
  type Channel,
  type NotificationKind,
  type TaskStatus,
} from './contracts.ts';
import type {
  ChannelPort,
  Classifier,
  GatewayError,
  LocalAnswerPort,
  TaskDelegationPort,
} from './ports.ts';

/** The one identity the gateway serves. Any other sender is ignored (no reply, no read-through). */
export type OwnerIdentity = {
  readonly channel: Channel;
  readonly id: string;
};

export type GatewayDeps = {
  readonly owner: OwnerIdentity;
  readonly classify: Classifier;
  readonly localAnswer: LocalAnswerPort;
  readonly delegation: TaskDelegationPort;
  readonly channel: ChannelPort;
  readonly newId: () => string;
  /** How many delegation hops are allowed. 1 = an owner request may delegate once; no recursion. */
  readonly maxDelegationDepth?: number;
};

export type GatewayDecision = 'answered' | 'delegated' | 'depth_exceeded';

export type GatewayOutcome = {
  readonly decision: GatewayDecision;
  readonly correlationId?: string;
  readonly notified: readonly NotificationKind[];
};

/**
 * Handle one owner message: authorize, classify, then answer locally or delegate to Paperclip, and
 * notify the owner. Never messages anyone but the owner; never runs organizational work itself;
 * never recurses past the delegation depth. `depth` is 0 for an owner message.
 */
export const handleRequest = async (
  input: unknown,
  deps: GatewayDeps,
  depth = 0,
): Promise<Result<GatewayOutcome, GatewayError>> => {
  const parsed = gatewayRequestSchema.safeParse(input);
  if (!parsed.success) return err(appError('VALIDATION_FAILED', 'malformed gateway request'));
  const request = parsed.data;

  if (request.channel !== deps.owner.channel || request.senderId !== deps.owner.id)
    return err(appError('FORBIDDEN', 'sender is not the owner'));

  const notified: NotificationKind[] = [];
  const deliver = async (
    kind: NotificationKind,
    text: string,
    correlationId?: string,
  ): Promise<Result<void, GatewayError>> => {
    const sent = await deps.channel.send({
      channel: deps.owner.channel,
      recipientId: deps.owner.id,
      kind,
      text,
      ...(correlationId === undefined ? {} : { correlationId }),
    });
    if (sent.ok) notified.push(kind);
    return sent;
  };

  const decision = deps.classify(request, deps.newId);

  if (decision.kind === 'answer') {
    const answered = await deps.localAnswer.answer(request.text);
    if (!answered.ok) return answered;
    const sent = await deliver('answer', answered.value);
    return sent.ok ? ok({ decision: 'answered', notified }) : sent;
  }

  const maxDepth = deps.maxDelegationDepth ?? 1;
  if (depth >= maxDepth) {
    const sent = await deliver('blocked', 'Request not delegated: delegation depth exceeded.');
    return sent.ok ? ok({ decision: 'depth_exceeded', notified }) : sent;
  }

  const task = delegatedTaskSchema.safeParse(decision.task);
  if (!task.success) return err(appError('VALIDATION_FAILED', 'malformed delegated task'));

  const submitted = await deps.delegation.submit(task.data);
  if (!submitted.ok) return submitted;
  const { correlationId } = submitted.value;

  const progress = await deliver(
    'progress',
    `Delegated to Paperclip: ${task.data.title}.`,
    correlationId,
  );
  if (!progress.ok) return progress;

  const status = await deps.delegation.status(correlationId);
  if (!status.ok) return status;

  const result = await notifyStatus(status.value, deliver);
  if (!result.ok) return result;
  return ok({ decision: 'delegated', correlationId, notified });
};

const notifyStatus = async (
  status: TaskStatus,
  deliver: (
    kind: NotificationKind,
    text: string,
    correlationId?: string,
  ) => Promise<Result<void, GatewayError>>,
): Promise<Result<void, GatewayError>> => {
  if (status.state === 'completed')
    return deliver('result', status.result ?? 'Task completed.', status.correlationId);
  if (status.state === 'cancelled')
    return deliver('blocked', status.reason ?? 'Task was cancelled.', status.correlationId);
  if (status.state === 'failed')
    return deliver('blocked', status.reason ?? 'Task failed.', status.correlationId);
  if (status.state === 'blocked') {
    const reason = status.reason ?? 'Task blocked.';
    const kind: NotificationKind = /approval/i.test(reason) ? 'approval_request' : 'blocked';
    return deliver(kind, reason, status.correlationId);
  }
  return ok(undefined);
};
