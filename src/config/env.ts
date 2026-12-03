import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z
    .string()
    .trim()
    .min(1, 'DATABASE_URL is required (e.g. postgres://user:pass@localhost:5432/keystone_inventory)'),
  ABANDONED_RETRY_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
  EXPIRY_SWEEP_INTERVAL_MS: z.coerce.number().int().min(0).default(5_000),
  RUN_MIGRATIONS_ON_STARTUP: z.enum(['true', 'false']).optional().default('true'),
});

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}
