import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { Application } from '@eenv/shared';

interface ApplicationRow extends RowDataPacket {
  id: string;
  code: string;
  trigram: string | null;
  label: string;
  description: string | null;
}

function toApplication(row: ApplicationRow): Application {
  return {
    id: row.id,
    code: row.code,
    trigram: row.trigram,
    label: row.label,
    description: row.description,
  };
}

export async function listApplications(pool: Pool): Promise<Application[]> {
  const [rows] = await pool.query<ApplicationRow[]>(
    'SELECT id, code, trigram, label, description FROM eenv_applications ORDER BY code',
  );
  return rows.map(toApplication);
}
