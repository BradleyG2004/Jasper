import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ConfigError, loadConfig } from './config.js';

const BASE = {
  DB_HOST: '127.0.0.1',
  DB_PORT: '3306',
  DB_USER: 'eenv_app',
  DB_PASSWORD: 'x',
  DB_NAME: 'etat_env_mh',
  DB_CONNECTION_LIMIT: '10',
  PORT: '3001',
  NODE_ENV: 'test',
  SESSION_SECRET: 's'.repeat(32),
  APP_BASE_URL: 'http://localhost:5173',
  JASPER_MODELS: 'gemini-x',
};

void describe('loadConfig: SMTP', () => {
  void it('prints mails in the console when SMTP_USER is blank', () => {
    assert.equal(loadConfig({ ...BASE, SMTP_USER: ' ' }).smtp, null);
  });

  void it('defaults to Gmail over TLS and drops the spaces of an app password', () => {
    const { smtp } = loadConfig({
      ...BASE,
      SMTP_USER: 'moi@gmail.com',
      SMTP_PASSWORD: 'abcd efgh ijkl mnop',
    });
    assert.deepEqual(smtp, {
      host: 'smtp.gmail.com',
      port: 465,
      user: 'moi@gmail.com',
      password: 'abcdefghijklmnop',
    });
  });

  void it('refuses to boot with a user but no password', () => {
    assert.throws(() => loadConfig({ ...BASE, SMTP_USER: 'moi@gmail.com' }), ConfigError);
  });
});

void describe('loadConfig: DB_SSL', () => {
  void it('is off when unset or blank, on with "true" (TiDB Cloud)', () => {
    assert.equal(loadConfig(BASE).db.ssl, false);
    assert.equal(loadConfig({ ...BASE, DB_SSL: '' }).db.ssl, false);
    assert.equal(loadConfig({ ...BASE, DB_SSL: 'true' }).db.ssl, true);
  });
});

void describe('loadConfig: Brevo', () => {
  void it('needs a sender with the key, and is off without the key', () => {
    assert.equal(loadConfig(BASE).brevo, null);
    assert.throws(() => loadConfig({ ...BASE, BREVO_API_KEY: 'k' }), ConfigError);
    assert.deepEqual(loadConfig({ ...BASE, BREVO_API_KEY: 'k', BREVO_SENDER: 'a@b.fr' }).brevo, {
      apiKey: 'k',
      sender: 'a@b.fr',
    });
  });
});
