import { DATA_CLASSES } from '@aetherion/execution';
import { appError, err, isPrivateHttpUrl, ok, type AppError, type Result } from '@aetherion/shared';
import { z } from 'zod';

const envSchema = z.object({
  PAPERCLIP_API_URL: z.string().refine(isPrivateHttpUrl, 'must be loopback or Tailscale'),
  PAPERCLIP_API_KEY: z.string().min(1),
  PAPERCLIP_AGENT_ID: z.guid(),
  PAPERCLIP_COMPANY_ID: z.guid(),
  PAPERCLIP_RUN_ID: z.guid(),
  AETHERION_INFERENCE_URL: z
    .string()
    .refine(isPrivateHttpUrl, 'must be loopback or Tailscale')
    .default('http://127.0.0.1:4100'),
  AETHERION_INFERENCE_SECRET: z.string().min(32).max(256),
  AETHERION_AGENT_INSTRUCTIONS: z.string().min(1).max(8_000),
  AETHERION_DATA_CLASSES: z
    .string()
    .transform((value) => value.split(','))
    .pipe(z.array(z.enum(DATA_CLASSES)).min(1)),
});
export type WorkerConfig = z.infer<typeof envSchema>;

/** Errors name keys only, because values may be secrets. */
export const loadConfig = (
  env: Readonly<Record<string, string | undefined>>,
): Result<WorkerConfig, AppError<'VALIDATION_FAILED'>> => {
  const parsed = envSchema.safeParse(env);
  if (parsed.success) return ok(parsed.data);
  const keys = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))];
  return err(appError('VALIDATION_FAILED', `invalid environment: ${keys.join(', ')}`));
};
