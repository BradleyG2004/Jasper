import { randomUUID } from 'node:crypto';
import type { Pool, ResultSetHeader } from 'mysql2/promise';
import { NO_PASSWORD } from './password.js';

/** "prenom.nom@…" → "Prenom Nom". */
function displayNameOf(email: string): string {
  const local = email.split('@')[0] ?? email;
  return local
    .split(/[._-]+/)
    .filter((part) => part !== '')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/**
 * Makes sure every BOOTSTRAP_VALIDEURS email is a valideur. Missing accounts are created
 * without a password: their owner sets one with the "mot de passe oublié" flow
 * (docs/bootstrap.md). Idempotent: runs at every boot. Returns the emails created.
 */
export async function bootstrapValideurs(pool: Pool, emails: string[]): Promise<string[]> {
  const created: string[] = [];
  for (const email of emails) {
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT IGNORE INTO eenv_users (id, email, display_name, password_hash, role, email_verified_at)
       VALUES (?, ?, ?, ?, 'valideur', ?)`,
      [randomUUID(), email, displayNameOf(email), NO_PASSWORD, new Date()],
    );
    if (result.affectedRows === 1) created.push(email);
  }
  if (emails.length > 0) {
    await pool.query("UPDATE eenv_users SET role = 'valideur' WHERE email IN (?)", [emails]);
  }
  return created;
}
