import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';
import { passwordSchema, signupEmailSchema } from '@eenv/shared/auth';

// The single .env lives at the monorepo root (same depth from src/ and dist/).
export const ROOT_ENV_FILE = fileURLToPath(new URL('../../../.env', import.meta.url));
const PLACEHOLDER_PASSWORD = 'change-me';

const SECRET_MIN_LENGTH = 32;
const secret = z.string().min(SECRET_MIN_LENGTH, `at least ${SECRET_MIN_LENGTH} characters`);

/** Unset and blank both mean "absent". */
const blankAsUndefined = (raw: string | undefined): string | undefined =>
  raw === undefined || raw.trim() === '' ? undefined : raw.trim();

// Every variable is required: a missing one crashes the boot instead of silently defaulting.
const envSchema = z
  .object({
    DB_HOST: z.string().min(1),
    DB_PORT: z.coerce.number().int().positive(),
    DB_USER: z.string().min(1),
    DB_PASSWORD: z
      .string()
      .min(1)
      .refine(
        (value) => value !== PLACEHOLDER_PASSWORD,
        'still set to the .env.example placeholder',
      ),
    DB_NAME: z.string().min(1),
    DB_CONNECTION_LIMIT: z.coerce.number().int().positive(),
    // TLS to MySQL: required by managed databases such as TiDB Cloud. Local mysqld: leave unset.
    DB_SSL: z.string().optional().transform(blankAsUndefined).pipe(z.stringbool().default(false)),
    PORT: z.coerce.number().int().positive(),
    NODE_ENV: z.enum(['development', 'test', 'production']),
    // Signs the session cookie. Changing it signs every user out.
    SESSION_SECRET: secret,
    // Optional argon2 secret. Set it before the first account: changing or removing it later
    // invalidates every stored password.
    ARGON2_PEPPER: z.string().optional().transform(blankAsUndefined).pipe(secret.optional()),
    // Front-end origin used in mail links (verification, password reset).
    APP_BASE_URL: z.url().transform((raw) => raw.replace(/\/+$/, '')),
    // Comma-separated emails made valideur at boot (docs/bootstrap.md). May be empty.
    BOOTSTRAP_VALIDEURS: z
      .string()
      .optional()
      .transform((raw) =>
        (raw ?? '')
          .split(',')
          .map((email) => email.trim().toLowerCase())
          .filter((email) => email !== ''),
      )
      .pipe(z.array(signupEmailSchema)),
    // Set: the demandeur test account is created at boot with this password, hashed
    // (docs/bootstrap.md). Leave it unset in production.
    TEST_DEMANDEUR_PASSWORD: z
      .string()
      .optional()
      .transform(blankAsUndefined)
      .pipe(passwordSchema.optional()),
    // Exception to "everything required": without a key the API boots and Jasper answers
    // "unavailable" on the first message instead of blocking the calendar.
    GEMINI_API_KEY: z
      .string()
      .optional()
      .transform((raw) => blankAsUndefined(raw) ?? null),
    JASPER_MODELS: z
      .string()
      .transform((raw) =>
        raw
          .split(',')
          .map((model) => model.trim())
          .filter((model) => model !== ''),
      )
      .pipe(z.array(z.string().regex(/^[a-z0-9][a-z0-9.-]*$/, 'invalid model name')).min(1)),
    // Second exception: without SMTP_USER, mails are printed in the API console (dev, demos).
    SMTP_HOST: z
      .string()
      .optional()
      .transform((raw) => blankAsUndefined(raw) ?? 'smtp.gmail.com'),
    SMTP_PORT: z.coerce.number().int().positive().default(465),
    SMTP_USER: z.string().optional().transform(blankAsUndefined).pipe(z.email().optional()),
    // Gmail app password: Google shows it in groups of 4 letters, spaces are dropped.
    SMTP_PASSWORD: z
      .string()
      .optional()
      .transform((raw) => blankAsUndefined(raw?.replace(/\s+/g, ''))),
    // Brevo HTTP API (port 443): for hosts that block SMTP, such as Render's free plan. It wins
    // over SMTP when set. BREVO_SENDER must be a sender verified in Brevo.
    BREVO_API_KEY: z.string().optional().transform(blankAsUndefined),
    BREVO_SENDER: z.string().optional().transform(blankAsUndefined).pipe(z.email().optional()),
  })
  .refine((e) => e.BREVO_API_KEY === undefined || e.BREVO_SENDER !== undefined, {
    path: ['BREVO_SENDER'],
    error: 'required when BREVO_API_KEY is set (a sender verified in Brevo, see docs/email.md)',
  })
  .refine((e) => e.SMTP_USER === undefined || e.SMTP_PASSWORD !== undefined, {
    path: ['SMTP_PASSWORD'],
    error: 'required when SMTP_USER is set (Gmail: an app password, see docs/email.md)',
  });

export interface DbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  connectionLimit: number;
  ssl: boolean;
}

export interface JasperConfig {
  geminiApiKey: string | null;
  /** Fallback ladder, in order. */
  models: string[];
}

export interface AuthConfig {
  sessionSecret: string;
  pepper: Buffer | undefined;
  appBaseUrl: string;
  bootstrapValideurs: string[];
  testDemandeurPassword: string | undefined;
}

/** Mails through Brevo's HTTP API. */
export interface BrevoConfig {
  apiKey: string;
  sender: string;
}

/** Absent: mails go to the API console instead. */
export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  password: string;
}

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  db: DbConfig;
  auth: AuthConfig;
  jasper: JasperConfig;
  smtp: SmtpConfig | null;
  brevo: BrevoConfig | null;
}

export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

/**
 * How to generate the missing secrets, shown when SESSION_SECRET is missing. Never the values
 * themselves: logs are kept, copied and shared.
 */
function secretHint(env: NodeJS.ProcessEnv): string {
  const missing = ['SESSION_SECRET', 'ARGON2_PEPPER'].filter((key) => !env[key]?.trim());
  if (!missing.includes('SESSION_SECRET')) return '';
  return (
    `\n\nGenerate a value for ${missing.join(' and ')} (one run each) and add it to .env:\n` +
    `  node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
  );
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  loadDotenv({ path: ROOT_ENV_FILE, quiet: true });

  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new ConfigError(
      `Invalid environment (${ROOT_ENV_FILE}):\n${issues.join('\n')}${secretHint(env)}`,
    );
  }

  const e = parsed.data;
  return {
    nodeEnv: e.NODE_ENV,
    port: e.PORT,
    auth: {
      sessionSecret: e.SESSION_SECRET,
      pepper: e.ARGON2_PEPPER === undefined ? undefined : Buffer.from(e.ARGON2_PEPPER, 'utf8'),
      appBaseUrl: e.APP_BASE_URL,
      bootstrapValideurs: e.BOOTSTRAP_VALIDEURS,
      testDemandeurPassword: e.TEST_DEMANDEUR_PASSWORD,
    },
    db: {
      host: e.DB_HOST,
      port: e.DB_PORT,
      user: e.DB_USER,
      password: e.DB_PASSWORD,
      database: e.DB_NAME,
      connectionLimit: e.DB_CONNECTION_LIMIT,
      ssl: e.DB_SSL,
    },
    jasper: {
      geminiApiKey: e.GEMINI_API_KEY,
      models: e.JASPER_MODELS,
    },
    smtp:
      e.SMTP_USER === undefined || e.SMTP_PASSWORD === undefined
        ? null
        : { host: e.SMTP_HOST, port: e.SMTP_PORT, user: e.SMTP_USER, password: e.SMTP_PASSWORD },
    brevo:
      e.BREVO_API_KEY === undefined || e.BREVO_SENDER === undefined
        ? null
        : { apiKey: e.BREVO_API_KEY, sender: e.BREVO_SENDER },
  };
}
