import type { Logger } from 'pino';

export interface Email {
  to: string;
  subject: string;
  text: string;
}

/** Outgoing mail. Iteration 7 adds the SMTP implementation; until then mails are logged. */
export interface EmailNotifier {
  send(email: Email): Promise<void>;
}

/** Stub: writes the mail to the API console instead of sending it. */
export class ConsoleEmailNotifier implements EmailNotifier {
  constructor(private readonly logger: Pick<Logger, 'info'>) {}

  send({ to, subject, text }: Email): Promise<void> {
    this.logger.info(`Email (stub, non envoyé) à ${to} — ${subject}\n${text}`);
    return Promise.resolve();
  }
}
