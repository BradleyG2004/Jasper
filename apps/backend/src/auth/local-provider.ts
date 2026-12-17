import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import type { Role, User } from '@eenv/shared';
import type { SignupInput } from '@eenv/shared/auth';
import { writeAudit } from '../audit.js';
import { isDuplicateKey, withTransaction } from '../db/transaction.js';
import type { Email, EmailNotifier } from '../email.js';
import { HttpError } from '../http/errors.js';
import { LoginThrottle } from './login-throttle.js';
import { hashPassword, verifyPassword } from './password.js';
import {
  SESSION_TTL_MS,
  type AuthProvider,
  type RequestContext,
  type Session,
} from './provider.js';

const HOUR_MS = 3_600_000;
const TOKEN_TTL_MS = { email_verification: 24 * HOUR_MS, password_reset: HOUR_MS };
/** One reset mail per user in this window: the previous link still works meanwhile. */
const RESET_COOLDOWN_MS = 5 * 60_000;
/** `last_seen_at` / expiry are rewritten at most this often per session. */
const SESSION_TOUCH_MS = 5 * 60_000;

type TokenKind = keyof typeof TOKEN_TTL_MS;

interface UserRow extends RowDataPacket {
  id: string;
  email: string;
  display_name: string;
  role: Role;
  is_test_account: number;
  password_hash: string;
  email_verified_at: Date | null;
  last_login_at: Date | null;
}

interface SessionUserRow extends UserRow {
  session_last_seen_at: Date;
  session_expires_at: Date;
}

const USER_COLUMNS = `u.id, u.email, u.display_name, u.role, u.is_test_account, u.password_hash,
  u.email_verified_at, u.last_login_at`;

function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    lastLoginAt: row.last_login_at?.toISOString() ?? null,
    isTestAccount: row.is_test_account === 1,
  };
}

function sha256(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

const invalidToken = (): HttpError =>
  new HttpError(400, 'INVALID_TOKEN', 'Lien invalide ou expiré : refais une demande.');

export interface LocalAuthDeps {
  pool: Pool;
  notifier: EmailNotifier;
  /** Front-end origin used in mail links, e.g. http://localhost:5173. */
  appBaseUrl: string;
  pepper?: Buffer;
  throttle?: LoginThrottle;
  now?: () => Date;
}

export class LocalAuthProvider implements AuthProvider {
  readonly name = 'local';
  private readonly pool: Pool;
  private readonly throttle: LoginThrottle;
  private readonly now: () => Date;
  /** Hash checked for unknown emails, so they cost as much time as known ones. */
  private dummyHash: Promise<string> | undefined;

  constructor(private readonly deps: LocalAuthDeps) {
    this.pool = deps.pool;
    this.throttle = deps.throttle ?? new LoginThrottle();
    this.now = deps.now ?? (() => new Date());
  }

  async signup({ email, displayName, password }: SignupInput): Promise<User> {
    const id = randomUUID();
    const passwordHash = await hashPassword(password, this.deps.pepper);
    let token: string;
    try {
      token = await withTransaction(this.pool, async (conn) => {
        await conn.execute(
          'INSERT INTO eenv_users (id, email, display_name, password_hash) VALUES (?, ?, ?, ?)',
          [id, email, displayName, passwordHash],
        );
        await writeAudit(conn, {
          entityType: 'user',
          entityId: id,
          action: 'user_signup',
          actor: email,
          after: { email, displayName, role: 'demandeur' },
        });
        return this.issueToken(conn, id, 'email_verification');
      });
    } catch (err) {
      if (isDuplicateKey(err)) {
        throw new HttpError(409, 'EMAIL_TAKEN', 'Un compte existe déjà avec cet email.');
      }
      throw err;
    }
    await this.mail(email, 'Vérifie ton adresse email', [
      `Bonjour ${displayName},`,
      'Pour activer ton compte État env, ouvre ce lien (valable 24 h) :',
      this.link('/auth/verify-email', token),
    ]);
    return { id, email, displayName, role: 'demandeur', lastLoginAt: null, isTestAccount: false };
  }

  async verifyEmail(token: string): Promise<User> {
    const userId = await this.consumeToken(token, 'email_verification');
    await this.pool.execute(
      'UPDATE eenv_users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?',
      [this.now(), userId],
    );
    return toUser(await this.requireUser('u.id = ?', userId));
  }

  async login(email: string, password: string, ctx: RequestContext): Promise<Session> {
    const now = this.now();
    this.assertNotLocked(email, now);
    const row = await this.findUser('u.email = ?', email);
    this.dummyHash ??= hashPassword(randomUUID(), this.deps.pepper);
    const stored = row?.password_hash ?? (await this.dummyHash);
    if (!(await verifyPassword(stored, password, this.deps.pepper)) || !row) {
      this.throttle.fail(email, now.getTime());
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email ou mot de passe incorrect.');
    }
    if (!row.email_verified_at) {
      throw new HttpError(
        403,
        'EMAIL_NOT_VERIFIED',
        'Vérifie d’abord ton adresse email (lien reçu à l’inscription).',
      );
    }
    this.throttle.clear(email);

    const id = randomUUID();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
    // Expired sessions of this user are purged here: no background job needed.
    await this.pool.execute('DELETE FROM eenv_sessions WHERE user_id = ? AND expires_at <= ?', [
      row.id,
      now,
    ]);
    await this.pool.execute(
      `INSERT INTO eenv_sessions (id, user_id, issued_at, expires_at, last_seen_at, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, row.id, now, expiresAt, now, ctx.ip.slice(0, 45), ctx.userAgent.slice(0, 500)],
    );
    await this.pool.execute('UPDATE eenv_users SET last_login_at = ? WHERE id = ?', [now, row.id]);
    return { id, user: { ...toUser(row), lastLoginAt: now.toISOString() }, expiresAt };
  }

  async logout(sessionId: string): Promise<void> {
    await this.pool.execute('DELETE FROM eenv_sessions WHERE id = ?', [sessionId]);
  }

  async requestPasswordReset(email: string): Promise<void> {
    const row = await this.findUser('u.email = ?', email);
    if (!row) return;
    // Anyone may call this route: without a cooldown, a script could flood the inbox.
    const [recent] = await this.pool.query<RowDataPacket[]>(
      `SELECT 1 FROM eenv_auth_tokens
        WHERE user_id = ? AND kind = 'password_reset' AND consumed_at IS NULL AND created_at > ?`,
      [row.id, new Date(this.now().getTime() - RESET_COOLDOWN_MS)],
    );
    if (recent.length > 0) return;
    const token = await this.issueToken(this.pool, row.id, 'password_reset');
    await this.mail(row.email, 'Réinitialisation de ton mot de passe', [
      `Bonjour ${row.display_name},`,
      'Pour choisir un nouveau mot de passe, ouvre ce lien (valable 1 h) :',
      this.link('/auth/reset', token),
      'Si tu n’es pas à l’origine de cette demande, ignore ce message.',
    ]);
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const userId = await this.consumeToken(token, 'password_reset');
    const passwordHash = await hashPassword(newPassword, this.deps.pepper);
    // The reset link proves the mailbox: it also verifies the email.
    await this.pool.execute(
      `UPDATE eenv_users SET password_hash = ?, email_verified_at = COALESCE(email_verified_at, ?)
       WHERE id = ?`,
      [passwordHash, this.now(), userId],
    );
    await this.pool.execute('DELETE FROM eenv_sessions WHERE user_id = ?', [userId]);
    this.throttle.clear((await this.requireUser('u.id = ?', userId)).email);
  }

  async changePassword(sessionId: string, currentPassword: string, newPassword: string) {
    const now = this.now();
    const row = await this.findSessionUser(sessionId);
    if (!row) throw new HttpError(401, 'UNAUTHENTICATED', 'Authentication required');
    this.assertNotLocked(row.email, now);
    if (!(await verifyPassword(row.password_hash, currentPassword, this.deps.pepper))) {
      this.throttle.fail(row.email, now.getTime());
      throw new HttpError(400, 'INVALID_PASSWORD', 'Mot de passe actuel incorrect.');
    }
    const passwordHash = await hashPassword(newPassword, this.deps.pepper);
    await this.pool.execute('UPDATE eenv_users SET password_hash = ? WHERE id = ?', [
      passwordHash,
      row.id,
    ]);
    await this.pool.execute('DELETE FROM eenv_sessions WHERE user_id = ? AND id <> ?', [
      row.id,
      sessionId,
    ]);
  }

  async getUserBySession(sessionId: string): Promise<User | null> {
    const row = await this.findSessionUser(sessionId);
    if (!row) return null;
    const now = this.now();
    if (row.session_expires_at <= now) {
      await this.logout(sessionId);
      return null;
    }
    if (now.getTime() - row.session_last_seen_at.getTime() > SESSION_TOUCH_MS) {
      await this.pool.execute(
        'UPDATE eenv_sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?',
        [now, new Date(now.getTime() + SESSION_TTL_MS), sessionId],
      );
    }
    return toUser(row);
  }

  private assertNotLocked(email: string, now: Date): void {
    const retryAfterSeconds = this.throttle.retryAfter(email, now.getTime());
    if (retryAfterSeconds > 0) {
      const minutes = Math.ceil(retryAfterSeconds / 60);
      throw new HttpError(
        429,
        'LOGIN_LOCKED',
        `Trop de tentatives : réessaie dans ${minutes} min.`,
        { retryAfterSeconds },
      );
    }
  }

  private async findUser(where: string, value: string): Promise<UserRow | undefined> {
    const [rows] = await this.pool.query<UserRow[]>(
      `SELECT ${USER_COLUMNS} FROM eenv_users u WHERE ${where}`,
      [value],
    );
    return rows[0];
  }

  private async requireUser(where: string, value: string): Promise<UserRow> {
    const row = await this.findUser(where, value);
    if (!row) throw invalidToken();
    return row;
  }

  private async findSessionUser(sessionId: string): Promise<SessionUserRow | undefined> {
    const [rows] = await this.pool.query<SessionUserRow[]>(
      `SELECT ${USER_COLUMNS}, s.last_seen_at AS session_last_seen_at,
              s.expires_at AS session_expires_at
       FROM eenv_sessions s JOIN eenv_users u ON u.id = s.user_id
       WHERE s.id = ?`,
      [sessionId],
    );
    return rows[0];
  }

  /** Stores the token's hash and returns the clear token (32 random bytes, base64url). */
  private async issueToken(
    db: Pool | PoolConnection,
    userId: string,
    kind: TokenKind,
  ): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(this.now().getTime() + TOKEN_TTL_MS[kind]);
    await db.execute(
      `INSERT INTO eenv_auth_tokens (id, user_id, kind, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [randomUUID(), userId, kind, sha256(token), expiresAt, this.now()],
    );
    return token;
  }

  /** Marks a valid token consumed (once, even under concurrent calls); returns its user id. */
  private async consumeToken(token: string, kind: TokenKind): Promise<string> {
    const now = this.now();
    const [rows] = await this.pool.query<(RowDataPacket & { id: string; user_id: string })[]>(
      `SELECT id, user_id FROM eenv_auth_tokens
       WHERE token_hash = ? AND kind = ? AND consumed_at IS NULL AND expires_at > ?`,
      [sha256(token), kind, now],
    );
    const row = rows[0];
    if (!row) throw invalidToken();
    const [result] = await this.pool.execute<ResultSetHeader>(
      'UPDATE eenv_auth_tokens SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL',
      [now, row.id],
    );
    if (result.affectedRows !== 1) throw invalidToken();
    return row.user_id;
  }

  private link(path: string, token: string): string {
    return `${this.deps.appBaseUrl}${path}?token=${token}`;
  }

  private mail(to: string, subject: string, lines: string[]): Promise<void> {
    const email: Email = { to, subject, text: lines.join('\n\n') };
    return this.deps.notifier.send(email);
  }
}
