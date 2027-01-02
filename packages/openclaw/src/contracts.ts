import { DATA_CLASSES, TASK_TYPES } from '@aetherion/execution';
import { z } from 'zod';

/** Channels OpenClaw can bridge. Telegram is first (ADR 0012); others are added later. */
export const CHANNELS = ['telegram'] as const;
export type Channel = (typeof CHANNELS)[number];

const idField = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

/** An owner message arriving from a channel, validated at the channel trust boundary. */
export const gatewayRequestSchema = z.strictObject({
  channel: z.enum(CHANNELS),
  // The channel-native sender identity (e.g. a Telegram user id), checked against the allowlist.
  senderId: z.string().min(1).max(128),
  text: z.string().min(1).max(4_000),
  receivedAt: z.iso.datetime(),
});
export type GatewayRequest = z.infer<typeof gatewayRequestSchema>;

/**
 * A unit of organizational work handed to Paperclip. OpenClaw never executes it: Paperclip owns
 * assignment and running (ADR 0010). The idempotency key makes a retried submit create one task.
 */
export const delegatedTaskSchema = z.strictObject({
  correlationId: idField,
  idempotencyKey: idField,
  type: z.enum(TASK_TYPES),
  dataClass: z.enum(DATA_CLASSES).default('private'),
  title: z.string().min(1).max(200),
  description: z.string().min(1).max(4_000),
  acceptance: z.array(z.string().min(1).max(500)).min(1).max(20),
});
export type DelegatedTask = z.infer<typeof delegatedTaskSchema>;

/** The router's typed decision: answer locally, or delegate to Paperclip. No third path. */
export type RouteDecision =
  { readonly kind: 'answer' } | { readonly kind: 'delegate'; readonly task: DelegatedTask };

export const TASK_STATES = [
  'submitted',
  'in_progress',
  'blocked',
  'completed',
  'cancelled',
  'failed',
] as const;
export type TaskState = (typeof TASK_STATES)[number];

/** States a task never leaves. A poller stops here; it must never poll a task indefinitely. */
export const TERMINAL_TASK_STATES = ['completed', 'cancelled', 'failed'] as const;
export const isTerminalTaskState = (state: TaskState): boolean =>
  (TERMINAL_TASK_STATES as readonly string[]).includes(state);

export const taskStatusSchema = z.strictObject({
  correlationId: idField,
  state: z.enum(TASK_STATES),
  // Present when completed; the task's answer text.
  result: z.string().min(1).max(60_000).optional(),
  // Present when blocked; why it stopped (never an authorization to bypass).
  reason: z.string().min(1).max(500).optional(),
});
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const NOTIFICATION_KINDS = [
  'answer',
  'progress',
  'result',
  'blocked',
  'approval_request',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** A message OpenClaw delivers to the owner. Only the owner is ever messaged without approval. */
export const notificationSchema = z.strictObject({
  channel: z.enum(CHANNELS),
  recipientId: z.string().min(1).max(128),
  kind: z.enum(NOTIFICATION_KINDS),
  text: z.string().min(1).max(60_000),
  correlationId: idField.optional(),
});
export type Notification = z.infer<typeof notificationSchema>;
