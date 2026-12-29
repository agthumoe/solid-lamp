import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';

import { chatToolSchema, type ChatMessage, type StreamEvent } from '@aetherion/llm';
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

const textSchema = z.string().max(512_000);
const contentSchema = z.union([
  textSchema,
  z.array(z.object({ type: z.literal('text'), text: textSchema })).max(256),
]);
const messageSchema = z.discriminatedUnion('role', [
  z.object({ role: z.enum(['system', 'developer', 'user']), content: contentSchema }),
  z.object({
    role: z.literal('assistant'),
    content: contentSchema.nullish(),
    tool_calls: z
      .array(
        z.object({
          id: z.string().max(128),
          function: z.object({ name: z.string().min(1).max(128), arguments: textSchema }),
        }),
      )
      .max(8)
      .optional(),
  }),
  z.object({ role: z.literal('tool'), content: contentSchema, tool_call_id: z.string().max(128) }),
]);
const chatBodySchema = z.object({
  model: z.string().max(128),
  messages: z.array(messageSchema).min(1).max(256),
  tools: z
    .array(
      z.object({
        type: z.literal('function'),
        function: z.object({
          name: chatToolSchema.shape.function.shape.name,
          description: z.string().max(4000).default(''),
          parameters: z.record(z.string(), z.unknown()).default({ type: 'object' }),
        }),
      }),
    )
    .max(64)
    .optional(),
  stream: z.boolean().default(false),
  stream_options: z.object({ include_usage: z.boolean().default(false) }).nullish(),
  max_tokens: z.int().min(1).max(32_768).nullish(),
  max_completion_tokens: z.int().min(1).max(32_768).nullish(),
  response_format: z
    .discriminatedUnion('type', [
      z.object({ type: z.literal('text') }),
      z.object({ type: z.literal('json_object') }),
      z.object({
        type: z.literal('json_schema'),
        json_schema: z.object({ schema: z.record(z.string(), z.unknown()) }),
      }),
    ])
    .optional(),
});
type Body = z.infer<typeof chatBodySchema>;

const plain = (content: z.infer<typeof contentSchema> | null | undefined): string =>
  typeof content === 'string' ? content : (content ?? []).map(({ text }) => text).join('');

// Undefined when tool arguments are not JSON or a tool result matches no earlier call.
const toMessages = (messages: Body['messages']): ChatMessage[] | undefined => {
  const toolNames = new Map<string, string>();
  const converted: ChatMessage[] = [];
  for (const message of messages) {
    if (message.role === 'tool') {
      const name = toolNames.get(message.tool_call_id);
      if (name === undefined) return undefined;
      converted.push({ role: 'tool', content: plain(message.content), tool_name: name });
    } else if (message.role === 'assistant') {
      const calls = message.tool_calls ?? [];
      const toolCalls: NonNullable<ChatMessage['tool_calls']> = [];
      for (const { id, function: fn } of calls) {
        toolNames.set(id, fn.name);
        try {
          toolCalls.push({ function: { name: fn.name, arguments: JSON.parse(fn.arguments) } });
        } catch {
          return undefined;
        }
      }
      converted.push({
        role: 'assistant',
        content: plain(message.content),
        ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
      });
    } else
      converted.push({
        role: message.role === 'user' ? 'user' : 'system',
        content: plain(message.content),
      });
  }
  return converted;
};

const toFormat = (format: Body['response_format']) => {
  if (format?.type === 'json_object') return 'json' as const;
  return format?.type === 'json_schema' ? format.json_schema.schema : undefined;
};

const errorBody = ({ status, code, message }: Failure) => ({
  error: { message, code, type: status < 500 ? 'invalid_request_error' : 'server_error' },
});
const send = (reply: FastifyReply, problem: Failure) =>
  reply.code(problem.status).send(errorBody(problem));

type Done = Extract<StreamEvent, { type: 'done' }>;
const toolCalls = (done: Done) =>
  done.toolCalls.map((call, index) => ({
    index,
    id: `call_${randomUUID()}`,
    type: 'function' as const,
    function: { name: call.name, arguments: JSON.stringify(call.arguments ?? {}) },
  }));
const finishReason = (done: Done) => (done.toolCalls.length > 0 ? 'tool_calls' : done.finishReason);
const usage = (done: Done) => ({
  prompt_tokens: done.tokensIn,
  completion_tokens: done.tokensOut,
  total_tokens: done.tokensIn + done.tokensOut,
});

/** Chat Completions subset: text, tools, structured output and streaming. */
export const registerOpenAiRoutes = (app: FastifyInstance, deps: CompatDeps): void => {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  // Runs before the body is read, so an unknown caller cannot make the process parse one.
  const guarded = {
    config: { auth: 'client' },
    onRequest: async (request: FastifyRequest, reply: FastifyReply) => {
      if (!deps.clients.authenticate(request.headers.authorization)) return send(reply, denied);
    },
  } as const;
  const denied = failure('UNAUTHENTICATED', 'missing or invalid client key');

  typed.get('/v1/models', guarded, (request, reply) => {
    const client = deps.clients.authenticate(request.headers.authorization);
    if (!client) return send(reply, denied);
    return reply.send({
      object: 'list',
      data: modelNames(client, deps.models()).map((id) => ({
        id,
        object: 'model',
        created: 0,
        owned_by: 'aetherion',
      })),
    });
  });

  typed.post(
    '/v1/chat/completions',
    { ...guarded, schema: { body: chatBodySchema } },
    async (request, reply) => {
      const client = deps.clients.authenticate(request.headers.authorization);
      if (!client) return send(reply, denied);
      const { body } = request;
      const role = roleFor(client, deps.models(), body.model);
      if (!role) return send(reply, failure('NOT_FOUND', 'model not found'));
      const messages = toMessages(body.messages);
      if (!messages) return send(reply, failure('VALIDATION_FAILED', 'invalid tool call history'));
      const started = await startClientCall(deps, client, request, reply, {
        role,
        messages,
        tools: body.tools,
        format: toFormat(body.response_format),
        maxTokens: body.max_completion_tokens ?? body.max_tokens ?? undefined,
      });
      if (!('events' in started)) return send(reply, started);
      const head = {
        id: `chatcmpl-${randomUUID()}`,
        created: Math.floor(deps.now() / 1000),
        model: body.model,
      };
      if (!body.stream) {
        const result = await collect(started.events);
        if (!result.ok) return send(reply, result.failure);
        const calls = toolCalls(result.done).map(({ id, type, function: fn }) => ({
          id,
          type,
          function: fn,
        }));
        return reply.send({
          ...head,
          object: 'chat.completion',
          choices: [
            {
              index: 0,
              message: {
                role: 'assistant',
                content: result.text,
                ...(calls.length > 0 ? { tool_calls: calls } : {}),
              },
              finish_reason: finishReason(result.done),
            },
          ],
          usage: usage(result.done),
        });
      }
      const data = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;
      const chunk = (delta: object, finish_reason: string | null = null) =>
        data({
          ...head,
          object: 'chat.completion.chunk',
          choices: [{ index: 0, delta, finish_reason }],
        });
      const lines = async function* () {
        yield chunk({ role: 'assistant', content: '' });
        for await (const event of started.events) {
          if (event.type === 'token') yield chunk({ content: event.text });
          else if (event.type === 'error') {
            yield data(errorBody(failure(event.error.code, event.error.message)));
            return;
          } else {
            if (event.toolCalls.length > 0) yield chunk({ tool_calls: toolCalls(event) });
            yield chunk({}, finishReason(event));
            if (body.stream_options?.include_usage)
              yield data({
                ...head,
                object: 'chat.completion.chunk',
                choices: [],
                usage: usage(event),
              });
            yield 'data: [DONE]\n\n';
          }
        }
      };
      return reply
        .header('content-type', 'text/event-stream')
        .header('cache-control', 'no-store')
        .send(Readable.from(lines()));
    },
  );
};
