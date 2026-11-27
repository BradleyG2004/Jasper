import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { Environment } from '@eenv/shared';

interface EnvironmentRow extends RowDataPacket {
  id: string;
  code: string;
  label: string;
  description: string | null;
  is_active: number;
  sort_order: number;
}

function toEnvironment(row: EnvironmentRow): Environment {
  return {
    id: row.id,
    code: row.code,
    label: row.label,
    description: row.description,
    isActive: row.is_active === 1,
    sortOrder: row.sort_order,
  };
}

export async function listEnvironments(pool: Pool): Promise<Environment[]> {
  const [rows] = await pool.query<EnvironmentRow[]>(
    `SELECT id, code, label, description, is_active, sort_order
       FROM eenv_environments
      ORDER BY sort_order, code`,
  );
  return rows.map(toEnvironment);
}
