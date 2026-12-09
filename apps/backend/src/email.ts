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
