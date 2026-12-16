import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { OccupationCategory, OccupationType } from '@eenv/shared';

interface OccupationTypeRow extends RowDataPacket {
  id: string;
  code: string;
  label: string;
  category: OccupationCategory;
  color_hex: string;
  requires_requester: number;
  allows_conflict: number;
  blocks_availability: number;
}

function toOccupationType(row: OccupationTypeRow): OccupationType {
  return {
    id: row.id,
    code: row.code,
    label: row.label,
    category: row.category,
    colorHex: row.color_hex,
    requiresRequester: row.requires_requester === 1,
    allowsConflict: row.allows_conflict === 1,
    blocksAvailability: row.blocks_availability === 1,
  };
}

export async function listOccupationTypes(pool: Pool): Promise<OccupationType[]> {
  const [rows] = await pool.query<OccupationTypeRow[]>(
    `SELECT id, code, label, category, color_hex, requires_requester, allows_conflict,
            blocks_availability
       FROM eenv_occupation_types
      ORDER BY category, label`, // ENUM order: utilisation first
  );
  return rows.map(toOccupationType);
}
