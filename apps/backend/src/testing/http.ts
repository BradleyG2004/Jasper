/** Boots the real Express app on an ephemeral port, with a cookie-keeping HTTP client. */
import type { AddressInfo } from 'node:net';
import type { Pool } from 'mysql2/promise';
import { pino } from 'pino';
import type { Role } from '@eenv/shared';
import { createApp } from '../app.js';
import { LocalAuthProvider } from '../auth/local-provider.js';
import type { LLMProvider } from '../jasper/llm.js';
import { emailHooks } from '../notifications.js';
import { MailBox } from './db.js';

export const TEST_PASSWORD = 'Premier-mdp-1';

const offlineLlm: LLMProvider = {
  name: 'offline',
  isConfigured: () => false,
  stream: () => Promise.reject(new Error('offline LLM')),
};

export interface TestApp {
  url: string;
  mails: MailBox;
  close: () => Promise<void>;
}

export async function startTestApp(pool: Pool, staticDir?: string): Promise<TestApp> {
  const mails = new MailBox();
  const authProvider = new LocalAuthProvider({
    pool,
    notifier: mails,
    appBaseUrl: 'http://app.test',
  });
  const app = createApp({
    pool,
    logger: pino({ level: 'silent' }),
    authProvider,
    llmProvider: offlineLlm,
    notifier: mails,
    hooks: emailHooks({
      pool,
      notifier: mails,
      appBaseUrl: 'http://app.test',
      logger: pino({ level: 'silent' }),
    }),
    sessionSecret: 'test-session-secret-0123456789abcdef',
    staticDir,
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    mails,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          resolve();
        });
      }),
  };
}

export interface TestResponse {
  status: number;
  /** Parsed JSON body, the text for other types, `undefined` when empty. */
  body: unknown;
  headers: Headers;
  setCookie: string[];
  /** The raw body, for binary files (.xlsx). */
  bytes: Uint8Array;
}

/** One browser: keeps cookies and echoes the CSRF cookie in X-CSRF-Token, like the UI. */
export class TestClient {
  private readonly jar = new Map<string, string>();

  constructor(private readonly baseUrl: string) {}

  cookie(name: string): string | undefined {
    return this.jar.get(name);
  }

  setCookie(name: string, value: string): void {
    this.jar.set(name, value);
  }

  get(path: string): Promise<TestResponse> {
    return this.send('GET', path);
  }

  post(path: string, body?: unknown, { csrf = true } = {}): Promise<TestResponse> {
    return this.send('POST', path, body, csrf);
  }

  patch(path: string, body?: unknown): Promise<TestResponse> {
    return this.send('PATCH', path, body);
  }

  delete(path: string): Promise<TestResponse> {
    return this.send('DELETE', path);
  }

  /** Posts `content` as the raw body (a CSV file). */
  upload(path: string, content: string | Uint8Array, type = 'text/csv'): Promise<TestResponse> {
    return this.send('POST', path, content, true, type);
  }

  private async send(
    method: string,
    path: string,
    body?: unknown,
    csrf = true,
    rawType?: string,
  ): Promise<TestResponse> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = rawType ?? 'application/json';
    if (this.jar.size > 0) {
      headers.Cookie = [...this.jar].map(([name, value]) => `${name}=${value}`).join('; ');
    }
    const token = this.jar.get('eenv_csrf');
    if (csrf && token) headers['X-CSRF-Token'] = token;

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined && {
        body: rawType ? (body as string | Uint8Array) : JSON.stringify(body),
      }),
    });
    const setCookie = res.headers.getSetCookie();
    for (const header of setCookie) this.store(header);
    // ignoreBOM keeps a leading BOM in the text, so CSV tests can check it.
    const bytes = new Uint8Array(await res.arrayBuffer());
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
    const json = res.headers.get('content-type')?.includes('application/json') ?? false;
    return {
      status: res.status,
      body: text === '' ? undefined : json ? JSON.parse(text) : text,
      headers: res.headers,
      setCookie,
      bytes,
    };
  }

  private store(header: string): void {
    const pair = header.split(';')[0] ?? '';
    const name = pair.slice(0, pair.indexOf('=')).trim();
    const value = pair.slice(pair.indexOf('=') + 1);
    if (value === '' || /expires=Thu, 01 Jan 1970/i.test(header)) this.jar.delete(name);
    else this.jar.set(name, value);
  }
}

/** Signs a new verified account in through the HTTP API; `role` is set directly in SQL. */
export async function signedInClient(
  app: TestApp,
  pool: Pool,
  email: string,
  role: Role = 'demandeur',
): Promise<TestClient> {
  const client = new TestClient(app.url);
  await client.get('/api/auth/me'); // picks up the CSRF cookie
  const signup = await client.post('/api/auth/signup', {
    email,
    displayName: email.split('@')[0],
    password: TEST_PASSWORD,
  });
  if (signup.status !== 201) throw new Error(`signup failed: ${JSON.stringify(signup.body)}`);
  await client.post('/api/auth/verify-email', { token: app.mails.tokenOf(email) });
  await pool.execute('UPDATE eenv_users SET role = ? WHERE email = ?', [role, email]);
  const login = await client.post('/api/auth/login', { email, password: TEST_PASSWORD });
  if (login.status !== 200) throw new Error(`login failed: ${JSON.stringify(login.body)}`);
  return client;
}
