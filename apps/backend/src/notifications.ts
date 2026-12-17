/**
 * Workflow signals. Iteration 7 plugs the real mailer in through EmailNotifier; the routes
 * only call these hooks, after their transaction has committed. A failed mail is logged, never
 * thrown: the action is already saved, an error would make the user retry it.
 */
import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { Logger } from 'pino';
import type { ReservationRequest, User } from '@eenv/shared';
import type { EmailNotifier } from './email.js';

export interface WorkflowHooks {
  onReservationCreated(reservation: ReservationRequest): Promise<void>;
  onReservationDecided(reservation: ReservationRequest, decider: User): Promise<void>;
  /** `summary`: one French sentence, e.g. « Version 9.0 ajoutée à PLEIADE-GD ». */
  onCatalogChanged(change: { actor: User; summary: string }): Promise<void>;
}

export interface EmailHooksDeps {
  pool: Pool;
  notifier: EmailNotifier;
  /** Front-end origin, for the links in the mails. */
  appBaseUrl: string;
  logger: Pick<Logger, 'error'>;
}

const day = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' });

/** "du 15 déc. 2026 au 18 déc. 2026": `endAt` is exclusive. */
function period(reservation: ReservationRequest): string {
  const lastDay = new Date(Date.parse(reservation.endAt) - 86_400_000);
  return `du ${day.format(new Date(reservation.startAt))} au ${day.format(lastDay)}`;
}

export function emailHooks({ pool, notifier, appBaseUrl, logger }: EmailHooksDeps): WorkflowHooks {
  const logged =
    <A extends unknown[]>(hook: string, send: (...args: A) => Promise<void>) =>
    async (...args: A): Promise<void> => {
      try {
        await send(...args);
      } catch (err) {
        logger.error({ err }, `${hook}: notification failed`);
      }
    };

  async function mailValideurs(except: string, subject: string, text: string): Promise<void> {
    const [rows] = await pool.query<(RowDataPacket & { email: string })[]>(
      "SELECT email FROM eenv_users WHERE role = 'valideur' AND email <> ?",
      [except],
    );
    // In parallel: the demandeur waits for these mails, at most one timeout instead of one each.
    await Promise.all(rows.map(({ email }) => notifier.send({ to: email, subject, text })));
  }

  const link = (reservation: ReservationRequest) => `${appBaseUrl}/reservations/${reservation.id}`;

  return {
    onReservationCreated: logged('onReservationCreated', (reservation: ReservationRequest) =>
      mailValideurs(
        reservation.demandeur.email,
        `Nouvelle demande de réservation : ${reservation.environment.code}`,
        `${reservation.demandeur.displayName} demande ${reservation.environment.code} ` +
          `${period(reservation)} pour le projet « ${reservation.projectName} » ` +
          `(équipe ${reservation.teamName}).\n\nPour la traiter : ${link(reservation)}`,
      ),
    ),

    onReservationDecided: logged(
      'onReservationDecided',
      (reservation: ReservationRequest, decider: User) => {
        const approved = reservation.status === 'approved';
        return notifier.send({
          to: reservation.demandeur.email,
          subject: `Ta demande de réservation est ${approved ? 'acceptée' : 'refusée'}`,
          text:
            `Bonjour ${reservation.demandeur.displayName},\n\n` +
            `${decider.displayName} a ${approved ? 'accepté' : 'refusé'} ta demande ` +
            `${reservation.environment.code} ${period(reservation)} ` +
            `(projet « ${reservation.projectName} »).` +
            (reservation.decisionReason ? `\n\nMotif : ${reservation.decisionReason}` : '') +
            `\n\nDétail : ${link(reservation)}`,
        });
      },
    ),

    onCatalogChanged: logged(
      'onCatalogChanged',
      ({ actor, summary }: { actor: User; summary: string }) =>
        mailValideurs(
          actor.email,
          'Catalogue des applications modifié',
          `${summary} (par ${actor.displayName}).\n\nCatalogue : ${appBaseUrl}/catalog`,
        ),
    ),
  };
}
