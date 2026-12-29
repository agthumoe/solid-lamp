import type { Logger } from '@aetherion/shared';

import type { DataClass, TaskType } from '../contracts/common.ts';
import type { Rejection, RoutingDecision } from '../policy/route.ts';
import type { SelectionCode } from '../policy/reason-codes.ts';
import type { RuntimeError } from '../registry/runtime.ts';

export type AttemptOutcome = 'accepted' | 'schema_failed' | 'quality_failed' | RuntimeError['code'];

export type AttemptTrace = {
  readonly runtimeId: string;
  readonly outcome: AttemptOutcome;
  readonly durationMs: number;
  readonly tokensIn: number;
  readonly tokensOut: number;
};

/** Safe to store and show: identifiers, codes and numbers only. Never prompts, output or paths. */
export type RoutingTrace = {
  readonly taskId: string;
  readonly taskType: TaskType;
  readonly dataClass: DataClass;
  readonly decision: RoutingDecision['status'];
  readonly candidates: readonly {
    readonly runtimeId: string;
    readonly reasons: readonly SelectionCode[];
  }[];
  readonly rejected: readonly Rejection[];
  readonly attempts: readonly AttemptTrace[];
};

export type TraceSink = (trace: RoutingTrace) => void;

/** The shared logger's schema has no field for lists, so each step is its own event. */
export const createLogTraceSink =
  (logger: Logger): TraceSink =>
  (trace) => {
    const log = logger.child({ runId: trace.taskId });
    log.info({
      event: `routing.${trace.decision}`,
      outcome: trace.decision === 'selected' ? 'complete' : 'skipped',
      role: trace.taskType,
      count: trace.candidates.length,
    });
    for (const { runtimeId, reasons } of trace.rejected)
      for (const reason of reasons)
        log.info({
          event: 'routing.rejected',
          outcome: 'skipped',
          role: runtimeId,
          errorCode: reason,
        });
    for (const attempt of trace.attempts)
      log.info({
        event: 'routing.attempt',
        outcome: attempt.outcome === 'accepted' ? 'complete' : 'failed',
        role: attempt.runtimeId,
        durationMs: attempt.durationMs,
        count: attempt.tokensIn + attempt.tokensOut,
        ...(attempt.outcome === 'accepted' ? {} : { errorCode: attempt.outcome }),
      });
  };
