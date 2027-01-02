import { appError, err, ok } from '@aetherion/shared';

import type { DelegatedTask, Notification, TaskState } from '../contracts.ts';
import type { ChannelPort, LocalAnswerPort, TaskDelegationPort } from '../ports.ts';

/** In-memory channel that records what the gateway would have sent. `fail` simulates an outage. */
export type FakeChannel = ChannelPort & { readonly sent: readonly Notification[] };
export const createFakeChannel = (fail = false): FakeChannel => {
  const sent: Notification[] = [];
  return {
    sent,
    send: (notification) => {
      if (fail) return Promise.resolve(err(appError('UNAVAILABLE', 'channel unavailable')));
      sent.push(notification);
      return Promise.resolve(ok(undefined));
    },
  };
};

/**
 * In-memory stand-in for the Paperclip bridge. Deduplicates on `idempotencyKey` (a retried submit
 * returns the first correlation id and records no second task) and returns a fixed status.
 */
export type FakeDelegation = TaskDelegationPort & {
  readonly submissions: readonly DelegatedTask[];
};
export const createFakeDelegation = (outcome: {
  readonly state: TaskState;
  readonly result?: string;
  readonly reason?: string;
}): FakeDelegation => {
  const submissions: DelegatedTask[] = [];
  const byKey = new Map<string, string>();
  return {
    submissions,
    submit: (task) => {
      const existing = byKey.get(task.idempotencyKey);
      if (existing !== undefined) return Promise.resolve(ok({ correlationId: existing }));
      byKey.set(task.idempotencyKey, task.correlationId);
      submissions.push(task);
      return Promise.resolve(ok({ correlationId: task.correlationId }));
    },
    status: (correlationId) =>
      Promise.resolve(
        ok({
          correlationId,
          state: outcome.state,
          ...(outcome.result === undefined ? {} : { result: outcome.result }),
          ...(outcome.reason === undefined ? {} : { reason: outcome.reason }),
        }),
      ),
  };
};

/** Local answer port that always returns the same text; stands in for local inference. */
export const createStaticLocalAnswer = (text: string): LocalAnswerPort => ({
  answer: () => Promise.resolve(ok(text)),
});
