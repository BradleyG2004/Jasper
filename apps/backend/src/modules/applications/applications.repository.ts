import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { Application } from '@eenv/shared';

interface ApplicationRow extends RowDataPacket {
  id: string;
  code: string;
  trigram: string | null;
  label: string;
  description: string | null;
  is_active: number;
}

const SELECT_APPLICATIONS =
  'SELECT id, code, trigram, label, description, is_active FROM eenv_applications';

function toApplication(row: ApplicationRow): Application {
  return {
    id: row.id,
    code: row.code,
    trigram: row.trigram,
    label: row.label,
    description: row.description,
    isActive: row.is_active === 1,
  };
}

export async function listApplications(pool: Pool): Promise<Application[]> {
  const [rows] = await pool.query<ApplicationRow[]>(`${SELECT_APPLICATIONS} ORDER BY code`);
  return rows.map(toApplication);
}

export async function findApplicationByCode(
  db: Pool | PoolConnection,
  code: string,
  { lock = false } = {},
): Promise<Application | null> {
  const [rows] = await db.query<ApplicationRow[]>(
    `${SELECT_APPLICATIONS} WHERE code = ?${lock ? ' FOR UPDATE' : ''}`,
    [code],
  );
  return rows[0] ? toApplication(rows[0]) : null;
}
