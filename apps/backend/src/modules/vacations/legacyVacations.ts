/**
 * Clean-up of the legacy `vacation` occupation type, which becomes its own blocking entity
 * (eenv_env_vacations). The plan is computed read-only, so the dry-run script and the
 * migration share it: active vacation occupations are converted, cancelled ones are only
 * deleted, then the type goes. Nothing here writes.
 */
import type { Knex } from 'knex';

export const LEGACY_VACATION_TYPE = 'vacation';
const REASON_MAX = 500;

export interface LegacyVacation {
  occupationId: string;
  envCode: string;
  environmentId: string;
  title: string;
  description: string | null;
  requesterLabel: string | null;
  startAt: Date;
  endAt: Date;
  status: 'active' | 'cancelled';
  authorUpn: string;
}

export interface VacationConversion {
  legacy: LegacyVacation;
  reason: string;
  /** User matching the occupation's author, or null when none does. */
  createdBy: string | null;
  /** Active occupations of other types on the same env and period (kept, reported). */
  overlapping: { title: string; startAt: Date; endAt: Date }[];
}

export interface VacationCleanupPlan {
  typeExists: boolean;
  convert: VacationConversion[];
  /** Cancelled vacation occupations: deleted, not converted. */
  drop: LegacyVacation[];
}

/** "title — description (requester)", cut to the column size. */
export function vacationReason(
  legacy: Pick<LegacyVacation, 'title' | 'description' | 'requesterLabel'>,
): string {
  const parts = [legacy.title.trim()];
  if (legacy.description?.trim()) parts.push(`— ${legacy.description.trim()}`);
  if (legacy.requesterLabel?.trim()) parts.push(`(${legacy.requesterLabel.trim()})`);
  const reason = parts.join(' ');
  return reason.length <= REASON_MAX ? reason : `${reason.slice(0, REASON_MAX - 1)}…`;
}

interface LegacyRow {
  id: string;
  env_code: string;
  environment_id: string;
  title: string;
  description: string | null;
  requester_label: string | null;
  start_at: Date;
  end_at: Date;
  status: 'active' | 'cancelled';
  author_upn: string;
}

export async function planVacationCleanup(knex: Knex): Promise<VacationCleanupPlan> {
  const type: { id: string } | undefined = await knex('eenv_occupation_types')
    .where({ code: LEGACY_VACATION_TYPE })
    .first('id');
  if (!type) return { typeExists: false, convert: [], drop: [] };

  const rows: LegacyRow[] = await knex('eenv_occupations as o')
    .join('eenv_environments as e', 'e.id', 'o.environment_id')
    .where('o.type_id', type.id)
    .orderBy(['e.code', 'o.start_at'])
    .select(
      'o.id',
      'e.code as env_code',
      'o.environment_id',
      'o.title',
      'o.description',
      'o.requester_label',
      'o.start_at',
      'o.end_at',
      'o.status',
      'o.author_upn',
    );
  const legacies: LegacyVacation[] = rows.map((row) => ({
    occupationId: row.id,
    envCode: row.env_code,
    environmentId: row.environment_id,
    title: row.title,
    description: row.description,
    requesterLabel: row.requester_label,
    startAt: row.start_at,
    endAt: row.end_at,
    status: row.status,
    authorUpn: row.author_upn,
  }));

  const convert: VacationConversion[] = [];
  for (const legacy of legacies.filter((l) => l.status === 'active')) {
    const user: { id: string } | undefined = await knex('eenv_users')
      .whereRaw('LOWER(email) = ?', [legacy.authorUpn.trim().toLowerCase()])
      .first('id');
    const overlapping: { title: string; start_at: Date; end_at: Date }[] = await knex(
      'eenv_occupations',
    )
      .where({ environment_id: legacy.environmentId, status: 'active' })
      .whereNot('id', legacy.occupationId)
      .whereNot('type_id', type.id)
      .where('start_at', '<', legacy.endAt)
      .where('end_at', '>', legacy.startAt)
      .orderBy('start_at')
      .select('title', 'start_at', 'end_at');
    convert.push({
      legacy,
      reason: vacationReason(legacy),
      createdBy: user?.id ?? null,
      overlapping: overlapping.map((o) => ({
        title: o.title,
        startAt: o.start_at,
        endAt: o.end_at,
      })),
    });
  }
  return { typeExists: true, convert, drop: legacies.filter((l) => l.status === 'cancelled') };
}
