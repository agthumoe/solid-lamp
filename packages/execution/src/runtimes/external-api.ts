import { err, ok } from '@aetherion/shared';
import { z } from 'zod';

import {
  runtimeError,
  type InferenceRuntime,
  type RuntimeDescriptor,
  type RuntimeError,
} from '../registry/runtime.ts';

export type ExternalApiOptions = {
  readonly descriptor: RuntimeDescriptor;
  // OpenAI-compatible base URL, HTTPS only, for example https://api.example.com/v1
  readonly baseUrl: string;
  readonly model: string;
  readonly apiKey: string;
  readonly fetch?: typeof fetch;
};

const responseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullish() }),
        finish_reason: z.string().nullish(),
      }),
    )
    .min(1),
  usage: z.object({
    prompt_tokens: z.int().nonnegative(),
    completion_tokens: z.int().nonnegative(),
  }),
});

const statusCode = (status: number): RuntimeError['code'] => {
  if (status === 401 || status === 403) return 'AUTH_REQUIRED';
  if (status === 402 || status === 429) return 'PROVIDER_LIMIT';
  return 'FAILED';
};

/** Off by default, and reached only when a request names this runtime. */
export const createExternalApiRuntime = (options: ExternalApiOptions): InferenceRuntime => {
  if (new URL(options.baseUrl).protocol !== 'https:')
    throw new Error(`runtime ${options.descriptor.id}: base URL must use https`);
  const send = options.fetch ?? fetch;
  return {
    contract: 'inference',
    descriptor: options.descriptor,
    // No probe: a health check must not contact a paid provider.
    health: () => Promise.resolve({ status: 'ready' }),
    run: async (task, { signal, maxOutputTokens, jsonSchema }) => {
      try {
        const response = await send(`${options.baseUrl}/chat/completions`, {
          method: 'POST',
          redirect: 'error',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${options.apiKey}`,
          },
          body: JSON.stringify({
            model: options.model,
            messages: task.messages.map(({ role, content }) => ({ role, content })),
            max_tokens: maxOutputTokens,
            ...(jsonSchema
              ? {
                  response_format: {
                    type: 'json_schema',
                    json_schema: { name: 'output', schema: jsonSchema },
                  },
                }
              : {}),
          }),
          signal,
        });
        if (!response.ok) {
          await response.body?.cancel();
          return err(runtimeError(statusCode(response.status), 'external API refused the request'));
        }
        const parsed = responseSchema.safeParse(await response.json());
        const choice = parsed.data?.choices[0];
        if (!parsed.success || !choice)
          return err(runtimeError('INVALID_OUTPUT', 'unexpected external API response'));
        return ok({
          text: choice.message.content ?? '',
          toolCalls: [],
          truncated: choice.finish_reason === 'length',
          tokensIn: parsed.data.usage.prompt_tokens,
          tokensOut: parsed.data.usage.completion_tokens,
        });
      } catch {
        // Not retried: the provider may already have charged for the request.
        return err(
          runtimeError(signal.aborted ? 'CANCELLED' : 'FAILED', 'external API call failed'),
        );
      }
    },
  };
};
