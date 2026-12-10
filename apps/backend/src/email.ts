import { createTransport, type Transporter } from 'nodemailer';
import type { Logger } from 'pino';
import type { BrevoConfig, SmtpConfig } from './config.js';

export interface Email {
  to: string;
  subject: string;
  text: string;
}

/** Outgoing mail. Iteration 7 adds the SMTP implementation; until then mails are logged. */
export interface EmailNotifier {
  send(email: Email): Promise<void>;
}

/**
 * Wraps a notifier so a failed mail is logged, never thrown: the action it reports is already
 * saved, and an error would make the user retry it.
 */
export function loggedNotifier(
  notifier: EmailNotifier,
  logger: Pick<Logger, 'error'>,
): EmailNotifier {
  return {
    send: async (email) => {
      try {
        await notifier.send(email);
      } catch (err) {
        logger.error({ err, subject: email.subject }, 'mail not sent');
      }
    },
  };
}

/** Stub: writes the mail to the API console instead of sending it. */
export class ConsoleEmailNotifier implements EmailNotifier {
  constructor(private readonly logger: Pick<Logger, 'info'>) {}

  send({ to, subject, text }: Email): Promise<void> {
    this.logger.info(`Email (stub, non envoyé) à ${to} — ${subject}\n${text}`);
    return Promise.resolve();
  }
}

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

/** Real mail through Brevo's HTTP API (HTTPS, so it passes where SMTP ports are blocked). */
export class BrevoEmailNotifier implements EmailNotifier {
  constructor(
    private readonly brevo: BrevoConfig,
    private readonly post: typeof fetch = fetch,
  ) {}

  async send({ to, subject, text }: Email): Promise<void> {
    const res = await this.post(BREVO_URL, {
      method: 'POST',
      headers: {
        'api-key': this.brevo.apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: 'État env - MH', email: this.brevo.sender },
        to: [{ email: to }],
        subject,
        textContent: text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    // The body names the cause (unverified sender, bad key, quota); never the key itself.
    if (!res.ok) throw new Error(`Brevo ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
}

/** Real mail over SMTP (TLS on port 465, STARTTLS otherwise), sent as « État env - MH ». */
export class SmtpEmailNotifier implements EmailNotifier {
  private readonly transport: Transporter;

  constructor(private readonly smtp: SmtpConfig) {
    this.transport = createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465,
      auth: { user: smtp.user, pass: smtp.password },
    });
  }

  /** Checks the connection and the login, without sending anything. */
  async verify(): Promise<void> {
    await this.transport.verify();
  }

  async send({ to, subject, text }: Email): Promise<void> {
    await this.transport.sendMail({
      from: { name: 'État env - MH', address: this.smtp.user },
      to,
      subject,
      text,
    });
  }
}
