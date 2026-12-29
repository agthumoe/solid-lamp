import { Readable } from 'node:stream';

import { chatMessageSchema, chatToolSchema, type StreamEvent } from '@aetherion/llm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import {
  collect,
  failure,
  modelNames,
  roleFor,
  startClientCall,
  type CompatDeps,
  type Failure,
} from './client-call.ts';

// Unknown fields are dropped, not refused: clients send options such as num_ctx and keep_alive
// that stay under this machine's control.
const chatBodySchema = z.object({
  model: z.string().max(128),
  messages: z
    .array(z.object({ ...chatMessageSchema.shape, content: z.string().max(512_000).default('') }))
    .min(1)
    .max(256),
  tools: z.array(chatToolSchema).max(64).optional(),
  think: z.boolean().optional(),
  stream: z.boolean().default(true),
  format: z.union([z.literal('json'), z.record(z.string(), z.unknown())]).optional(),
  options: z.object({ num_predict: z.int().max(32_768).optional() }).optional(),
});
const showBodySchema = z.object({
  model: z.string().max(128).optional(),
  name: z.string().max(128).optional(),
});

const send = (reply: FastifyReply, { status, message }: Failure) =>
  reply.code(status).send({ error: message });

const doneLine = (model: string, done: Extract<StreamEvent, { type: 'done' }>) => ({
  model,
  created_at: new Date().toISOString(),
  message: {
    role: 'assistant',
    content: '',
    ...(done.toolCalls.length > 0
      ? { tool_calls: done.toolCalls.map((call) => ({ function: call })) }
      : {}),
  },
  done: true,
  done_reason: done.finishReason,
  prompt_eval_count: done.tokensIn,
  eval_count: done.tokensOut,
  total_duration: Math.round(done.timings.totalMs * 1e6),
  load_duration: Math.round(done.timings.loadMs * 1e6),
  prompt_eval_duration: Math.round(done.timings.promptEvalMs * 1e6),
  eval_duration: Math.round(done.timings.evalMs * 1e6),
});

/** The native Ollama routes downstream platforms need: chat, tags and show. No model management. */
export const registerOllamaRoutes = (app: FastifyInstance, deps: CompatDeps): void => {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  // Runs before the body is read, so an unknown caller cannot make the process parse one.
  const guarded = {
    config: { auth: 'client' },
    onRequest: async (request: FastifyRequest, reply: FastifyReply) => {
      if (!deps.clients.authenticate(request.headers.authorization)) return send(reply, denied);
    },
  } as const;
  const identify = (request: FastifyRequest) =>
    deps.clients.authenticate(request.headers.authorization);
  const denied = failure('UNAUTHENTICATED', 'missing or invalid client key');
  const unknownModel = failure('NOT_FOUND', 'model not found');

  typed.get('/api/tags', guarded, (request, reply) => {
    const client = identify(request);
    if (!client) return send(reply, denied);
    return reply.send({
      models: modelNames(client, deps.models()).map((name) => ({ name, model: name })),
    });
  });

  typed.post('/api/show', { ...guarded, schema: { body: showBodySchema } }, (request, reply) => {
    const client = identify(request);
    if (!client) return send(reply, denied);
    const role = roleFor(client, deps.models(), request.body.model ?? request.body.name ?? '');
    const bound = role && deps.models().roles[role];
    if (!bound) return send(reply, unknownModel);
    return reply.send({
      capabilities: ['completion', 'tools'],
      model_info: {
        'general.architecture': 'aetherion',
        'aetherion.context_length': bound.num_ctx,
      },
    });
  });

  typed.post(
    '/api/chat',
    { ...guarded, schema: { body: chatBodySchema } },
    async (request, reply) => {
      const client = identify(request);
      if (!client) return send(reply, denied);
      const { model, messages, tools, think, format, options, stream } = request.body;
      const role = roleFor(client, deps.models(), model);
      if (!role) return send(reply, unknownModel);
      const limit = options?.num_predict;
      const started = await startClientCall(deps, client, request, reply, {
        role,
        messages,
        tools,
        think,
        format,
        // Ollama uses negative values for "no limit".
        maxTokens: limit !== undefined && limit > 0 ? limit : undefined,
      });
      if (!('events' in started)) return send(reply, started);
      if (!stream) {
        const result = await collect(started.events);
        if (!result.ok) return send(reply, result.failure);
        const last = doneLine(model, result.done);
        return reply.send({ ...last, message: { ...last.message, content: result.text } });
      }
      const lines = async function* () {
        for await (const event of started.events) {
          const line =
            event.type === 'done'
              ? doneLine(model, event)
              : event.type === 'error'
                ? { error: event.error.message }
                : {
                    model,
                    created_at: new Date().toISOString(),
                    message: { role: 'assistant', content: event.text },
                    done: false,
                  };
          yield `${JSON.stringify(line)}\n`;
        }
      };
      return reply
        .header('content-type', 'application/x-ndjson')
        .header('cache-control', 'no-store')
        .send(Readable.from(lines()));
    },
  );
};
