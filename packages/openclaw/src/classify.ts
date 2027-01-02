import type { DataClass, TaskType } from '@aetherion/execution';

import type { GatewayRequest } from './contracts.ts';
import type { Classifier } from './ports.ts';

/** FNV-1a over the parts, as base36. Deterministic and dependency-free; good enough for an
 * idempotency key within one owner's message stream (a real adapter may use a stronger digest). */
export const stableKey = (...parts: readonly string[]): string => {
  let hash = 0x811c9dc5;
  const joined = parts.join('\u0000');
  for (let i = 0; i < joined.length; i += 1) {
    hash ^= joined.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `k${hash.toString(36)}${joined.length.toString(36)}`.slice(0, 64);
};

export type PrefixClassifierConfig = {
  /** Messages starting with this (case-insensitive) are delegated; others are answered locally. */
  readonly delegatePrefix?: string;
  readonly type?: TaskType;
  readonly dataClass?: DataClass;
  readonly acceptance?: readonly string[];
};

/**
 * A minimal, deterministic router: an explicit command prefix delegates to Paperclip, everything
 * else is answered locally. Model-based classification is a later increment (local inference).
 */
export const prefixClassifier = (config: PrefixClassifierConfig = {}): Classifier => {
  const prefix = config.delegatePrefix ?? '/task';
  return (request: GatewayRequest, newId: () => string) => {
    const trimmed = request.text.trimStart();
    if (!trimmed.toLowerCase().startsWith(prefix.toLowerCase())) return { kind: 'answer' };
    const body = trimmed.slice(prefix.length).trim();
    const title = (body.split('\n')[0] ?? '').slice(0, 200) || 'Owner task';
    return {
      kind: 'delegate',
      task: {
        correlationId: newId(),
        idempotencyKey: stableKey(
          request.channel,
          request.senderId,
          request.receivedAt,
          request.text,
        ),
        type: config.type ?? 'tool_workflow',
        dataClass: config.dataClass ?? 'private',
        title,
        description: body.length > 0 ? body.slice(0, 4_000) : title,
        acceptance: [
          ...(config.acceptance ?? ['The owner-reported task is completed and summarized.']),
        ],
      },
    };
  };
};
