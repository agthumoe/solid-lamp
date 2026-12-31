import type { AppError, Result } from '@aetherion/shared';

import type {
  DelegatedTask,
  GatewayRequest,
  Notification,
  RouteDecision,
  TaskStatus,
} from './contracts.ts';

/** Errors the integration boundary may return. All are typed; nothing throws across a port. */
export type GatewayError = AppError<'VALIDATION_FAILED' | 'FORBIDDEN' | 'UNAVAILABLE' | 'CONFLICT'>;

/** Delivers a message to the owner. The adapter (real = Telegram) is injected; the core is pure. */
export type ChannelPort = {
  readonly send: (notification: Notification) => Promise<Result<void, GatewayError>>;
};

/**
 * Hands organizational work to Paperclip and reports its state back. OpenClaw delegates; it does
 * not run the task. `submit` is idempotent on `idempotencyKey` so a retry creates one task.
 */
export type TaskDelegationPort = {
  readonly submit: (
    task: DelegatedTask,
  ) => Promise<Result<{ readonly correlationId: string }, GatewayError>>;
  readonly status: (correlationId: string) => Promise<Result<TaskStatus, GatewayError>>;
};

/** Answers a routine question with local inference only (no cloud). */
export type LocalAnswerPort = {
  readonly answer: (text: string) => Promise<Result<string, GatewayError>>;
};

/**
 * Decides whether a request is answered locally or delegated. Pure and framework-free; `newId`
 * supplies correlation/idempotency ids so the decision is deterministic under test.
 */
export type Classifier = (request: GatewayRequest, newId: () => string) => RouteDecision;
