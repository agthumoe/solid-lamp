import {
  chatMessageSchema,
  resolveGenerationRole,
  rpcStatusFor,
  type RpcErrorCode,
  type StreamEvent,
} from '@aetherion/llm';
import type { ModelsConfig } from '@aetherion/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import type { GenerateCall, InferenceService } from '../gate/inference-service.ts';
import type { ClientDirectory, ClientRole, InferenceClientIdentity } from './client-directory.ts';

declare module 'fastify' {
  interface FastifyContextConfig {
    auth?: 'client';
  }
}

export type CompatDeps = {
  readonly service: InferenceService;
  readonly clients: ClientDirectory;
  readonly models: () => ModelsConfig;
  readonly now: () => number;
};

const MODEL_PREFIX = 'aetherion-';
const MIN_OUTPUT_TOKENS = 256;

export const modelNames = (client: InferenceClientIdentity, models: ModelsConfig): string[] =>
  client.roles.filter((role) => models.roles[role]).map((role) => `${MODEL_PREFIX}${role}`);

/** Clients see roles as model names, never real tags. Ollama clients may append `:latest`. */
export const roleFor = (
  client: InferenceClientIdentity,
  models: ModelsConfig,
  model: string,
): ClientRole | undefined => {
  const name = model.replace(/:latest$/, '');
  return modelNames(client, models).includes(name)
    ? (name.slice(MODEL_PREFIX.length) as ClientRole)
    : undefined;
};

export type Failure = {
  readonly status: number;
  readonly code: RpcErrorCode;
  readonly message: string;
};
export const failure = (code: RpcErrorCode, message: string): Failure => ({
  status: rpcStatusFor(code),
  code,
  message,
});

export type ClientEvent = Exclude<StreamEvent, { readonly type: 'started' }>;

/**
 * Starts one gated generation for an authenticated client. It resolves at the first output, so a
 * full queue or an outage is a real HTTP error and not a broken 200 stream.
 */
export const startClientCall = async (
  deps: CompatDeps,
  client: InferenceClientIdentity,
  request: FastifyRequest,
  reply: FastifyReply,
  call: GenerateCall,
): Promise<{ readonly events: AsyncIterable<ClientEvent> } | Failure> => {
  if (!call.messages.every((message) => chatMessageSchema.safeParse(message).success))
    return failure('VALIDATION_FAILED', 'unsupported message');
  const snapshot = resolveGenerationRole(deps.models(), call.role);
  if (!snapshot.ok) return failure(snapshot.error.code, snapshot.error.message);
  // Ollama silently drops the oldest messages on overflow, so refuse a prompt that cannot fit.
  const text = call.messages.map(({ content }) => content).join('') + JSON.stringify(call.tools);
  if (text.length / 4 + MIN_OUTPUT_TOKENS > snapshot.value.numCtx)
    return failure('VALIDATION_FAILED', 'prompt does not fit the model context');

  const controller = new AbortController();
  const cancel = () => controller.abort('CANCELLED');
  reply.raw.on('close', () => {
    if (!reply.raw.writableFinished) cancel();
  });
  request.raw.on('aborted', cancel);
  const stream = deps.service.stream(call, {
    priority: client.priority,
    deadline: new Date(deps.now() + client.timeoutMs),
    signal: controller.signal,
  });
  const iterator = stream[Symbol.asyncIterator]();
  const next = async (): Promise<ClientEvent | undefined> => {
    for (;;) {
      const step = await iterator.next();
      if (step.done) return undefined;
      if (step.value.type !== 'started') return step.value;
    }
  };
  const first = await next();
  if (!first) return failure('INTERNAL', 'generation ended without a result');
  if (first.type === 'error') return failure(first.error.code, first.error.message);
  return {
    events: (async function* () {
      let event: ClientEvent | undefined = first;
      try {
        while (event) {
          yield event;
          event = await next();
        }
      } finally {
        cancel(); // a no-op after normal completion
      }
    })(),
  };
};

export type Collected =
  | {
      readonly ok: true;
      readonly text: string;
      readonly done: Extract<StreamEvent, { type: 'done' }>;
    }
  | { readonly ok: false; readonly failure: Failure };

export const collect = async (events: AsyncIterable<ClientEvent>): Promise<Collected> => {
  let text = '';
  for await (const event of events) {
    if (event.type === 'token') text += event.text;
    else if (event.type === 'done') return { ok: true, text, done: event };
    else return { ok: false, failure: failure(event.error.code, event.error.message) };
  }
  return { ok: false, failure: failure('INTERNAL', 'generation ended without a result') };
};
