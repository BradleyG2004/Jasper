// Auth payload rules, shared by the API (validation) and the UI (live feedback), so both
// sides always enforce the same constraints. Runtime code: imported as `@eenv/shared/auth`.
import { z } from 'zod';

/** Sign-up is open, but only to company addresses. */
export const ALLOWED_EMAIL_DOMAIN = 'malakoffhumanis.com';

/** Long inputs would only make argon2 slower; no real password needs more. */
const MAX_PASSWORD_LENGTH = 256;

export interface PasswordRule {
  label: string;
  test: (password: string) => boolean;
}

export const PASSWORD_RULES: readonly PasswordRule[] = [
  { label: '10 caractères minimum', test: (pw) => pw.length >= 10 },
  { label: 'Une majuscule', test: (pw) => /[A-Z]/.test(pw) },
  { label: 'Un chiffre', test: (pw) => /\d/.test(pw) },
  { label: 'Un caractère spécial', test: (pw) => /[^A-Za-z0-9]/.test(pw) },
];

export function isPasswordStrong(password: string): boolean {
  return PASSWORD_RULES.every((rule) => rule.test(password));
}

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Adresse email invalide').max(255));

export const signupEmailSchema = emailSchema.refine(
  (email) => email.endsWith(`@${ALLOWED_EMAIL_DOMAIN}`),
  `Utilise ton adresse @${ALLOWED_EMAIL_DOMAIN}`,
);

export const passwordSchema = z
  .string()
  .max(MAX_PASSWORD_LENGTH, 'Mot de passe trop long')
  .refine(isPasswordStrong, 'Mot de passe trop faible');

/** Any submitted password (login, current password): only bounded, never judged. */
const anyPassword = z.string().min(1, 'Mot de passe requis').max(MAX_PASSWORD_LENGTH);

/** Email-verification and password-reset tokens: 32 random bytes, base64url. */
export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Lien invalide');

export const displayNameSchema = z.string().trim().min(2, 'Nom trop court').max(120);

export const signupSchema = z.object({
  email: signupEmailSchema,
  displayName: displayNameSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({ email: emailSchema, password: anyPassword });
export const requestPasswordResetSchema = z.object({ email: emailSchema });
export const verifyEmailSchema = z.object({ token: tokenSchema });
export const resetPasswordSchema = z.object({ token: tokenSchema, password: passwordSchema });
export const changePasswordSchema = z.object({
  currentPassword: anyPassword,
  newPassword: passwordSchema,
});

/** Reason of a promotion request, and of its rejection. */
export const reasonSchema = z
  .string()
  .trim()
  .min(10, '10 caractères minimum')
  .max(500, '500 caractères maximum');

export type SignupInput = z.infer<typeof signupSchema>;
