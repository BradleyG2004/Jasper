import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { Pool } from 'mysql2/promise';
import { openTestDb, skipWithoutDb, wipeAuthTables } from '../testing/db.js';
import {
  signedInClient,
  startTestApp,
  TEST_PASSWORD,
  TestClient,
  type TestApp,
} from '../testing/http.js';

const EMAIL = 'alice.martin@malakoffhumanis.com';

function errorCode(body: unknown): string | undefined {
  return (body as { error?: { code?: string } } | undefined)?.error?.code;
}

void describe('auth routes', { skip: skipWithoutDb }, () => {
  let pool: Pool;
  let app: TestApp;

  before(async () => {
    pool = await openTestDb();
    app = await startTestApp(pool);
  });
  after(async () => {
    await app.close();
    await pool.end();
  });
  beforeEach(async () => {
    await wipeAuthTables(pool);
  });

  void describe('CSRF', () => {
    void it('refuses a mutation without the X-CSRF-Token header', async () => {
      const client = new TestClient(app.url);
      await client.get('/api/auth/me');
      assert.ok(client.cookie('eenv_csrf'), 'CSRF cookie set on the first GET');
      const res = await client.post(
        '/api/auth/login',
        { email: EMAIL, password: 'x' },
        { csrf: false },
      );
      assert.equal(res.status, 403);
      assert.equal(errorCode(res.body), 'CSRF_INVALID');
    });

    void it('refuses a mutation when the header does not match the cookie', async () => {
      const res = await fetch(`${app.url}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: `eenv_csrf=${'A'.repeat(43)}`, 'X-CSRF-Token': 'B'.repeat(43) },
      });
      assert.equal(res.status, 403);
    });

    void it('refuses a mutation from a client that never got the cookie', async () => {
      const res = await new TestClient(app.url).post('/api/auth/logout');
      assert.equal(res.status, 403);
    });
  });

  void it('keeps the API behind a session', async () => {
    const client = new TestClient(app.url);
    assert.equal((await client.get('/api/environments')).status, 401);
    assert.equal((await client.get('/api/auth/me')).status, 401);
  });

  void it('signs up, verifies, logs in with a hardened cookie, then logs out', async () => {
    const client = new TestClient(app.url);
    await client.get('/api/auth/me');
    const signup = await client.post('/api/auth/signup', {
      email: EMAIL,
      displayName: 'Alice Martin',
      password: TEST_PASSWORD,
    });
    assert.equal(signup.status, 201);
    assert.equal((signup.body as { role: string }).role, 'demandeur');

    const early = await client.post('/api/auth/login', { email: EMAIL, password: TEST_PASSWORD });
    assert.equal(errorCode(early.body), 'EMAIL_NOT_VERIFIED');

    const token = app.mails.tokenOf(EMAIL);
    assert.equal((await client.post('/api/auth/verify-email', { token })).status, 200);

    const login = await client.post('/api/auth/login', { email: EMAIL, password: TEST_PASSWORD });
    assert.equal(login.status, 200);
    const cookie = login.setCookie.find((c) => c.startsWith('eenv_session='));
    assert.ok(cookie);
    for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Max-Age=43200', 'Path=/']) {
      assert.ok(cookie.includes(attribute), `${attribute} in ${cookie}`);
    }

    const me = await client.get('/api/auth/me');
    assert.equal((me.body as { email: string }).email, EMAIL);
    assert.equal((await client.get('/api/environments')).status, 200);

    assert.equal((await client.post('/api/auth/logout')).status, 204);
    assert.equal(client.cookie('eenv_session'), undefined, 'cookie cleared');
    assert.equal((await client.get('/api/auth/me')).status, 401);
  });

  void it('validates sign-up payloads with the shared rules', async () => {
    const client = new TestClient(app.url);
    await client.get('/api/auth/me');
    const weak = await client.post('/api/auth/signup', {
      email: EMAIL,
      displayName: 'Alice',
      password: 'faible',
    });
    assert.equal(weak.status, 400);
    const foreign = await client.post('/api/auth/signup', {
      email: 'alice@gmail.com',
      displayName: 'Alice',
      password: TEST_PASSWORD,
    });
    assert.equal(foreign.status, 400);
    assert.match(JSON.stringify(foreign.body), /@malakoffhumanis\.com/);
  });

  void it('answers a reset request the same way for unknown and known emails', async () => {
    const client = await signedInClient(app, pool, EMAIL);
    const unknown = await client.post('/api/auth/request-password-reset', {
      email: 'inconnu@malakoffhumanis.com',
    });
    const known = await client.post('/api/auth/request-password-reset', { email: EMAIL });
    assert.deepEqual([unknown.status, unknown.body], [200, undefined]);
    assert.deepEqual([known.status, known.body], [200, undefined]);

    const reset = await client.post('/api/auth/reset-password', {
      token: app.mails.tokenOf(EMAIL),
      password: 'Nouveau-mdp-2',
    });
    assert.equal(reset.status, 200);
    assert.equal((await client.get('/api/auth/me')).status, 401, 'reset signs every session out');
    const login = await client.post('/api/auth/login', { email: EMAIL, password: 'Nouveau-mdp-2' });
    assert.equal(login.status, 200);
  });

  void it('changes the password of the signed-in user', async () => {
    const client = await signedInClient(app, pool, EMAIL);
    const wrong = await client.post('/api/auth/change-password', {
      currentPassword: 'Mauvais-mdp-1',
      newPassword: 'Nouveau-mdp-2',
    });
    assert.equal(errorCode(wrong.body), 'INVALID_PASSWORD');
    const ok = await client.post('/api/auth/change-password', {
      currentPassword: TEST_PASSWORD,
      newPassword: 'Nouveau-mdp-2',
    });
    assert.equal(ok.status, 204);
    assert.equal((await client.get('/api/auth/me')).status, 200, 'current session kept');
  });

  void it('drops a session cookie whose signature was tampered with', async () => {
    const client = await signedInClient(app, pool, EMAIL);
    const signed = client.cookie('eenv_session') ?? '';
    // Flip the first character of the session id (cutting the end could break a %2F escape).
    const at = signed.indexOf('%3A') + 3;
    const flipped = signed[at] === 'a' ? 'b' : 'a';
    client.setCookie('eenv_session', signed.slice(0, at) + flipped + signed.slice(at + 1));
    assert.equal((await client.get('/api/auth/me')).status, 401);
    assert.equal(client.cookie('eenv_session'), undefined);
  });

  void it('lets a signed-in user reach Jasper (auth and CSRF pass)', async () => {
    const client = await signedInClient(app, pool, EMAIL);
    const res = await client.post('/api/jasper/chat', { session_id: 'abcdefgh', message: 'Salut' });
    assert.equal(res.status, 502, 'offline LLM: "unavailable", not 401/403');
  });
});
