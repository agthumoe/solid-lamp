export {
  CHANNELS,
  NOTIFICATION_KINDS,
  TASK_STATES,
  TERMINAL_TASK_STATES,
  delegatedTaskSchema,
  gatewayRequestSchema,
  isTerminalTaskState,
  notificationSchema,
  taskStatusSchema,
  type Channel,
  type DelegatedTask,
  type GatewayRequest,
  type Notification,
  type NotificationKind,
  type RouteDecision,
  type TaskState,
  type TaskStatus,
} from './contracts.ts';
export type {
  ChannelPort,
  Classifier,
  GatewayError,
  LocalAnswerPort,
  TaskDelegationPort,
} from './ports.ts';
export {
  handleRequest,
  type GatewayDecision,
  type GatewayDeps,
  type GatewayOutcome,
  type OwnerIdentity,
} from './gateway.ts';
export { prefixClassifier, stableKey, type PrefixClassifierConfig } from './classify.ts';
export {
  createFileCorrelationStore,
  createPaperclipDelegation,
  PAPERCLIP_SCHEMA,
  type CorrelationStore,
  type PaperclipDelegationOptions,
  type SubmissionRecord,
} from './paperclip.ts';
