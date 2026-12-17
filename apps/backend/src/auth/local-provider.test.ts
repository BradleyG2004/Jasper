import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import { HttpError } from '../http/errors.js';
import { MailBox, openTestDb, skipWithoutDb, TestClock, wipeAuthTables } from '../testing/db.js';
import { bootstrapTestDemandeur, bootstrapValideurs, TEST_DEMANDEUR_EMAIL } from './bootstrap.js';
import { LocalAuthProvider } from './local-provider.js';
import { SESSION_TTL_MS } from './provider.js';

const EMAIL = 'alice.martin@malakoffhumanis.com';
const PASSWORD = 'Premier-mdp-1';
const CTX = { ip: '127.0.0.1', userAgent: 'node-test' };
const MINUTE = 60_000;

async function rejectsWith(promise: Promise<unknown>, status: number, code: string) {
  await assert.rejects(promise, (err: unknown) => {
    assert.ok(err instanceof HttpError, `expected HttpError, got ${String(err)}`);
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    return true;
  });
}

void describe('LocalAuthProvider', { skip: skipWithoutDb }, () => {
  let pool: Pool;
  let mails: MailBox;
  let clock: TestClock;
  let auth: LocalAuthProvider;

  before(async () => {
    pool = await openTestDb();
  });
  after(async () => {
    await pool.end();
  });
  beforeEach(async () => {
    await wipeAuthTables(pool);
    mails = new MailBox();
    clock = new TestClock();
    auth = new LocalAuthProvider({
      pool,
      notifier: mails,
      appBaseUrl: 'http://app.test',
      now: clock.now,
    });
  });

  async function signupVerified(email = EMAIL): Promise<void> {
    await auth.signup({ email, displayName: 'Alice Martin', password: PASSWORD });
    await auth.verifyEmail(mails.tokenOf(email));
  }

  void describe('signup and email verification', () => {
    void it('creates an unverified demandeur and mails a 24 h verification link', async () => {
      const user = await auth.signup({ email: EMAIL, displayName: 'Alice', password: PASSWORD });
      assert.equal(user.role, 'demandeur');
      assert.match(mails.sent[0]?.text ?? '', /http:\/\/app\.test\/auth\/verify-email\?token=/);
      await rejectsWith(auth.login(EMAIL, PASSWORD, CTX), 403, 'EMAIL_NOT_VERIFIED');

      const [audit] = await pool.query<RowDataPacket[]>(
        "SELECT actor_upn FROM eenv_audit_log WHERE action = 'user_signup'",
      );
      assert.deepEqual(audit, [{ actor_upn: EMAIL }]);
    });

    void it('refuses a second account with the same email', async () => {
      await auth.signup({ email: EMAIL, displayName: 'Alice', password: PASSWORD });
      await rejectsWith(
        auth.signup({ email: EMAIL, displayName: 'Bis', password: PASSWORD }),
        409,
        'EMAIL_TAKEN',
      );
    });

    void it('verifies the email once, then lets the user sign in', async () => {
      await auth.signup({ email: EMAIL, displayName: 'Alice', password: PASSWORD });
      const token = mails.tokenOf(EMAIL);
      assert.equal((await auth.verifyEmail(token)).email, EMAIL);
      await rejectsWith(auth.verifyEmail(token), 400, 'INVALID_TOKEN');
      assert.equal((await auth.login(EMAIL, PASSWORD, CTX)).user.email, EMAIL);
    });

    void it('refuses a verification link older than 24 h', async () => {
      await auth.signup({ email: EMAIL, displayName: 'Alice', password: PASSWORD });
      clock.advance(24 * 60 * MINUTE + 1);
      await rejectsWith(auth.verifyEmail(mails.tokenOf(EMAIL)), 400, 'INVALID_TOKEN');
    });
  });

  void describe('login', () => {
    void it('refuses a wrong password or an unknown email with the same error', async () => {
      await signupVerified();
      await rejectsWith(auth.login(EMAIL, 'Mauvais-mdp-1', CTX), 401, 'INVALID_CREDENTIALS');
      await rejectsWith(
        auth.login('inconnu@malakoffhumanis.com', PASSWORD, CTX),
        401,
        'INVALID_CREDENTIALS',
      );
    });

    void it('locks the email for 30 min after 5 failures in 15 min', async () => {
      await signupVerified();
      for (let i = 0; i < 5; i++) {
        await rejectsWith(auth.login(EMAIL, 'Mauvais-mdp-1', CTX), 401, 'INVALID_CREDENTIALS');
        clock.advance(MINUTE);
      }
      // 6th attempt, 1 min after the lock started: locked, even with the right password.
      await assert.rejects(auth.login(EMAIL, PASSWORD, CTX), (err: unknown) => {
        assert.ok(err instanceof HttpError);
        assert.equal(err.code, 'LOGIN_LOCKED');
        assert.deepEqual(err.details, { retryAfterSeconds: 29 * 60 });
        assert.match(err.message, /29 min/);
        return true;
      });
      clock.advance(29 * MINUTE);
      assert.ok(await auth.login(EMAIL, PASSWORD, CTX));
    });

    void it('resets the failure count on a successful login', async () => {
      await signupVerified();
      for (let i = 0; i < 4; i++) {
        await rejectsWith(auth.login(EMAIL, 'Mauvais-mdp-1', CTX), 401, 'INVALID_CREDENTIALS');
      }
      await auth.login(EMAIL, PASSWORD, CTX);
      await rejectsWith(auth.login(EMAIL, 'Mauvais-mdp-1', CTX), 401, 'INVALID_CREDENTIALS');
      assert.ok(await auth.login(EMAIL, PASSWORD, CTX));
    });
  });

  void describe('session lifecycle', () => {
    void it('resolves the user until logout', async () => {
      await signupVerified();
      const session = await auth.login(EMAIL, PASSWORD, CTX);
      assert.equal((await auth.getUserBySession(session.id))?.email, EMAIL);
      assert.ok((await auth.getUserBySession(session.id))?.lastLoginAt);
      await auth.logout(session.id);
      assert.equal(await auth.getUserBySession(session.id), null);
    });

    void it('slides the 12 h expiry on activity and expires after 12 h idle', async () => {
      await signupVerified();
      const session = await auth.login(EMAIL, PASSWORD, CTX);
      clock.advance(11 * 60 * MINUTE);
      assert.ok(await auth.getUserBySession(session.id), 'active session refreshed at 11 h');
      clock.advance(11 * 60 * MINUTE);
      assert.ok(await auth.getUserBySession(session.id), 'still valid 22 h after login');
      clock.advance(SESSION_TTL_MS + 1);
      assert.equal(await auth.getUserBySession(session.id), null);
      const [rows] = await pool.query<RowDataPacket[]>('SELECT id FROM eenv_sessions');
      assert.equal(rows.length, 0, 'expired session deleted');
    });

    void it('returns null for an unknown session id', async () => {
      assert.equal(await auth.getUserBySession('00000000-0000-4000-8000-000000000000'), null);
    });
  });

  void describe('password reset', () => {
    void it('mails nothing for an unknown email', async () => {
      await auth.requestPasswordReset('inconnu@malakoffhumanis.com');
      assert.equal(mails.sent.length, 0);
    });

    void it('sets the new password once and signs out every session', async () => {
      await signupVerified();
      const session = await auth.login(EMAIL, PASSWORD, CTX);
      await auth.requestPasswordReset(EMAIL);
      const token = mails.tokenOf(EMAIL);
      assert.match(mails.sent.at(-1)?.text ?? '', /\/auth\/reset\?token=/);

      await auth.resetPassword(token, 'Nouveau-mdp-2');
      assert.equal(await auth.getUserBySession(session.id), null);
      await rejectsWith(auth.login(EMAIL, PASSWORD, CTX), 401, 'INVALID_CREDENTIALS');
      assert.ok(await auth.login(EMAIL, 'Nouveau-mdp-2', CTX));
      await rejectsWith(auth.resetPassword(token, 'Encore-mdp-3'), 400, 'INVALID_TOKEN');
    });

    void it('refuses a reset link older than 1 h', async () => {
      await signupVerified();
      await auth.requestPasswordReset(EMAIL);
      clock.advance(60 * MINUTE + 1);
      await rejectsWith(
        auth.resetPassword(mails.tokenOf(EMAIL), 'Nouveau-mdp-2'),
        400,
        'INVALID_TOKEN',
      );
    });

    void it('mails one link per 5 min, so the route cannot flood an inbox', async () => {
      await signupVerified();
      const before = mails.sent.length;
      await auth.requestPasswordReset(EMAIL);
      await auth.requestPasswordReset(EMAIL);
      assert.equal(mails.sent.length, before + 1);
      clock.advance(5 * MINUTE + 1);
      await auth.requestPasswordReset(EMAIL);
      assert.equal(mails.sent.length, before + 2);
    });

    void it('lifts a login lock', async () => {
      await signupVerified();
      for (let i = 0; i < 5; i++) {
        await rejectsWith(auth.login(EMAIL, 'Mauvais-mdp-1', CTX), 401, 'INVALID_CREDENTIALS');
      }
      await auth.requestPasswordReset(EMAIL);
      await auth.resetPassword(mails.tokenOf(EMAIL), 'Nouveau-mdp-2');
      assert.ok(await auth.login(EMAIL, 'Nouveau-mdp-2', CTX));
    });
  });

  void describe('changePassword', () => {
    void it('checks the current password and keeps only the current session', async () => {
      await signupVerified();
      const current = await auth.login(EMAIL, PASSWORD, CTX);
      const other = await auth.login(EMAIL, PASSWORD, CTX);
      await rejectsWith(
        auth.changePassword(current.id, 'Mauvais-mdp-1', 'Nouveau-mdp-2'),
        400,
        'INVALID_PASSWORD',
      );
      await auth.changePassword(current.id, PASSWORD, 'Nouveau-mdp-2');
      assert.ok(await auth.getUserBySession(current.id));
      assert.equal(await auth.getUserBySession(other.id), null);
      assert.ok(await auth.login(EMAIL, 'Nouveau-mdp-2', CTX));
    });

    void it('refuses an unknown session', async () => {
      await rejectsWith(
        auth.changePassword('00000000-0000-4000-8000-000000000000', PASSWORD, 'Nouveau-mdp-2'),
        401,
        'UNAUTHENTICATED',
      );
    });
  });

  void describe('bootstrapValideurs', () => {
    const BOOT = 'jean-paul.dupont@malakoffhumanis.com';

    void it('creates verified valideurs without password, once', async () => {
      assert.deepEqual(await bootstrapValideurs(pool, [BOOT]), [BOOT]);
      assert.deepEqual(await bootstrapValideurs(pool, [BOOT]), []);
      const [rows] = await pool.query<RowDataPacket[]>(
        'SELECT display_name, role, email_verified_at IS NOT NULL AS verified FROM eenv_users',
      );
      assert.deepEqual(rows, [{ display_name: 'Jean Paul Dupont', role: 'valideur', verified: 1 }]);
      await rejectsWith(auth.login(BOOT, PASSWORD, CTX), 401, 'INVALID_CREDENTIALS');
    });

    void it('sets the first password through the reset flow', async () => {
      await bootstrapValideurs(pool, [BOOT]);
      await auth.requestPasswordReset(BOOT);
      await auth.resetPassword(mails.tokenOf(BOOT), PASSWORD);
      assert.equal((await auth.login(BOOT, PASSWORD, CTX)).user.role, 'valideur');
    });

    void it('creates the flagged demandeur test account once, only with a password', async () => {
      assert.equal(await bootstrapTestDemandeur(pool, undefined, undefined), false);
      assert.equal(await bootstrapTestDemandeur(pool, PASSWORD, undefined), true);
      assert.equal(await bootstrapTestDemandeur(pool, 'Autre-mdp-2', undefined), false);
      const [rows] = await pool.query<RowDataPacket[]>(
        'SELECT password_hash, is_test_account FROM eenv_users WHERE email = ?',
        [TEST_DEMANDEUR_EMAIL],
      );
      const [row] = rows;
      assert.ok(row);
      assert.equal(row.is_test_account, 1);
      assert.match(String(row.password_hash), /^\$argon2id\$/);
      const { user } = await auth.login(TEST_DEMANDEUR_EMAIL, PASSWORD, CTX);
      assert.equal(user.role, 'demandeur');
      assert.equal(user.isTestAccount, true);
    });

    void it('promotes an existing demandeur', async () => {
      await signupVerified();
      await bootstrapValideurs(pool, [EMAIL]);
      assert.equal((await auth.login(EMAIL, PASSWORD, CTX)).user.role, 'valideur');
    });
  });
});
