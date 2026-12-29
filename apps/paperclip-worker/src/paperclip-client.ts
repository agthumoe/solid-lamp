import { appError, err, ok, type AppError, type Result } from '@aetherion/shared';
import { z } from 'zod';

const inboxItemSchema = z.object({
  id: z.guid(),
  status: z.string(),
  dependencyReady: z.boolean(),
  activeRun: z.object({ id: z.string() }).nullish(),
});
export type InboxItem = z.infer<typeof inboxItemSchema>;

const issueSchema = z.object({
  id: z.guid(),
  title: z.string(),
  description: z.string().nullish(),
  schemaBlocks: z
    .array(z.object({ schema: z.string(), version: z.number(), data: z.unknown() }))
    .nullish(),
});
export type Issue = z.infer<typeof issueSchema>;

export type ClientError = AppError<'CONFLICT' | 'UNAVAILABLE' | 'FORBIDDEN'>;
type Reply<T> = Promise<Result<T, ClientError>>;

export type SchemaBlock = {
  readonly schema: string;
  readonly version: number;
  readonly data: Readonly<Record<string, unknown>>;
};
export type IssueUpdate = {
  readonly status: 'done' | 'blocked';
  readonly comment: string;
  // Paperclip refuses `blocked` without this, and an agent may only name itself as owner.
  readonly unblockDescriptor?: {
    readonly owner: { readonly agentId: string };
    readonly action: string;
  };
  readonly commentSchemaBlocks?: readonly SchemaBlock[];
};
export type UsageEvent = {
  readonly issueId: string;
  readonly model: string;
  readonly inputTokens: number;
  readonly outputTokens: number;
};

export type PaperclipClient = {
  readonly inbox: () => Reply<InboxItem[]>;
  readonly checkout: (issueId: string) => Reply<unknown>;
  readonly issue: (issueId: string) => Reply<Issue>;
  readonly update: (issueId: string, update: IssueUpdate) => Reply<unknown>;
  readonly reportUsage: (event: UsageEvent) => Reply<unknown>;
};

export type ClientOptions = {
  readonly baseUrl: string;
  readonly token: string;
  readonly agentId: string;
  readonly companyId: string;
  readonly runId: string;
  // Called with the HTTP status when Paperclip refuses a request.
  readonly onRefused?: (status: number) => void;
  readonly fetch?: typeof globalThis.fetch;
};

const REQUEST_TIMEOUT_MS = 15_000;

/** Calls Paperclip as the running agent. The run token limits it to that agent and company. */
export const createPaperclipClient = (options: ClientOptions): PaperclipClient => {
  const request = async <T>(
    method: string,
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
  ): Reply<T> => {
    try {
      const response = await (options.fetch ?? globalThis.fetch)(`${options.baseUrl}/api${path}`, {
        method,
        headers: {
          authorization: `Bearer ${options.token}`,
          'content-type': 'application/json',
          'x-paperclip-run-id': options.runId,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.status === 409) return err(appError('CONFLICT', 'task is held by another run'));
      if (!response.ok) {
        options.onRefused?.(response.status);
        return err(appError('FORBIDDEN', `Paperclip answered ${String(response.status)}`));
      }
      const parsed = schema.safeParse(await response.json());
      return parsed.success
        ? ok(parsed.data)
        : err(appError('FORBIDDEN', 'Paperclip sent an unexpected reply'));
    } catch {
      return err(appError('UNAVAILABLE', 'Paperclip could not be reached'));
    }
  };
  const issuePath = (id: string) => `/issues/${encodeURIComponent(id)}`;

  return {
    inbox: () => request('GET', '/agents/me/inbox-lite', z.array(inboxItemSchema)),
    checkout: (id) =>
      request('POST', `${issuePath(id)}/checkout`, z.unknown(), {
        agentId: options.agentId,
        expectedStatuses: ['todo', 'blocked', 'in_progress'],
      }),
    issue: (id) => request('GET', issuePath(id), issueSchema),
    update: (id, update) => request('PATCH', issuePath(id), z.unknown(), update),
    reportUsage: ({ issueId, model, inputTokens, outputTokens }) =>
      request(
        'POST',
        `/companies/${encodeURIComponent(options.companyId)}/cost-events`,
        z.unknown(),
        {
          idempotencyKey: `${options.runId}:${issueId}`,
          agentId: options.agentId,
          issueId,
          heartbeatRunId: options.runId,
          provider: 'ollama',
          biller: 'local',
          billingType: 'fixed',
          costStatus: 'reported',
          model,
          inputTokens,
          outputTokens,
          costCents: 0,
          occurredAt: new Date().toISOString(),
        },
      ),
  };
};
