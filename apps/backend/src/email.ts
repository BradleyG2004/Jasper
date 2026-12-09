import { createTransport, type Transporter } from 'nodemailer';
import type { Logger } from 'pino';
import type { SmtpConfig } from './config.js';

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
