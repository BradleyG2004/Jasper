import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BrevoEmailNotifier } from './email.js';

const BREVO = { apiKey: 'xkeysib-test', sender: 'app@example.com' };
const MAIL = { to: 'alice@malakoffhumanis.com', subject: 'Sujet', text: 'Corps' };

void describe('BrevoEmailNotifier', () => {
  void it('posts the mail to the Brevo API with the key in a header', async () => {
    let url = '';
    let init: RequestInit = {};
    const notifier = new BrevoEmailNotifier(BREVO, (input, options) => {
      url = input as string;
      init = options ?? {};
      return Promise.resolve(new Response('{"messageId":"m1"}', { status: 201 }));
    });
    await notifier.send(MAIL);
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal((init.headers as Record<string, string>)['api-key'], 'xkeysib-test');
    assert.deepEqual(JSON.parse(init.body as string), {
      sender: { name: 'État env - MH', email: 'app@example.com' },
      to: [{ email: 'alice@malakoffhumanis.com' }],
      subject: 'Sujet',
      textContent: 'Corps',
    });
  });

  void it('throws with the cause when Brevo refuses', async () => {
    const notifier = new BrevoEmailNotifier(BREVO, () =>
      Promise.resolve(new Response('{"code":"unauthorized"}', { status: 401 })),
    );
    await assert.rejects(notifier.send(MAIL), /Brevo 401: .*unauthorized/);
  });
});
