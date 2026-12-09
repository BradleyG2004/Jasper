import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';
import type { Role } from '@eenv/shared';

// The single .env lives at the monorepo root (same depth from src/ and dist/).
export const ROOT_ENV_FILE = fileURLToPath(new URL('../../../.env', import.meta.url));
const PLACEHOLDER_PASSWORD = 'change-me';

const roleSchema = z.enum(['demandeur', 'valideur']) satisfies z.ZodType<Role>;

// Every variable is required: a missing one crashes the boot instead of silently defaulting.
const envSchema = z.object({
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().positive(),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z
    .string()
    .min(1)
    .refine((value) => value !== PLACEHOLDER_PASSWORD, 'still set to the .env.example placeholder'),
  DB_NAME: z.string().min(1),
  DB_CONNECTION_LIMIT: z.coerce.number().int().positive(),
  PORT: z.coerce.number().int().positive(),
  NODE_ENV: z.enum(['development', 'test', 'production']),
  MOCK_AUTH_DEFAULT_ROLE: roleSchema,
  // Exception to "everything required": without a key the API boots and Jasper answers
  // "unavailable" on the first message instead of blocking the calendar.
  GEMINI_API_KEY: z
    .string()
    .optional()
    .transform((raw) => (raw === undefined || raw.trim() === '' ? null : raw.trim())),
  JASPER_MODELS: z
    .string()
    .transform((raw) =>
      raw
        .split(',')
        .map((model) => model.trim())
        .filter((model) => model !== ''),
    )
    .pipe(z.array(z.string().regex(/^[a-z0-9][a-z0-9.-]*$/, 'invalid model name')).min(1)),
});

export interface DbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  connectionLimit: number;
}

export interface JasperConfig {
  geminiApiKey: string | null;
  /** Fallback ladder, in order. */
  models: string[];
}

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  db: DbConfig;
  mockAuthDefaultRole: Role;
  jasper: JasperConfig;
}

export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  loadDotenv({ path: ROOT_ENV_FILE, quiet: true });

  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new ConfigError(`Invalid environment (${ROOT_ENV_FILE}):\n${issues.join('\n')}`);
  }

  const e = parsed.data;
  if (e.NODE_ENV === 'production') {
    // Mock auth trusts client headers: it must never run in production.
    throw new ConfigError('Mock authentication is not allowed with NODE_ENV=production.');
  }

  return {
    nodeEnv: e.NODE_ENV,
    port: e.PORT,
    mockAuthDefaultRole: e.MOCK_AUTH_DEFAULT_ROLE,
    db: {
      host: e.DB_HOST,
      port: e.DB_PORT,
      user: e.DB_USER,
      password: e.DB_PASSWORD,
      database: e.DB_NAME,
      connectionLimit: e.DB_CONNECTION_LIMIT,
    },
    jasper: {
      geminiApiKey: e.GEMINI_API_KEY,
      models: e.JASPER_MODELS,
    },
  };
}
