import { randomUUID } from 'node:crypto';
import type { Pool, ResultSetHeader } from 'mysql2/promise';
import { hashPassword, NO_PASSWORD } from './password.js';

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

/** RFC 2606 reserved domain: no real mailbox, so no mail ever leaves for it. */
export const TEST_DEMANDEUR_EMAIL = 'demandeur-test@local.test';

const TEST_DEMANDEUR_NOTE =
  'Compte de test créé pour valider les parcours demandeur pendant le dev prototype. ' +
  'À clôturer avant mise en production réelle (scripts/purge-test-accounts.ts).';

/**
 * Creates the demandeur test account, email already verified, flagged is_test_account.
 * The password comes from TEST_DEMANDEUR_PASSWORD and only its argon2id hash is stored.
 * Never overwrites an existing account (its password may have been changed since).
 * Returns true when the account was created.
 */
export async function bootstrapTestDemandeur(
  pool: Pool,
  password: string | undefined,
  pepper: Buffer | undefined,
): Promise<boolean> {
  if (password === undefined) return false;
  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT IGNORE INTO eenv_users
       (id, email, display_name, password_hash, role, email_verified_at, is_test_account,
        test_account_note)
     VALUES (?, ?, 'Compte Test Demandeur', ?, 'demandeur', ?, 1, ?)`,
    [
      randomUUID(),
      TEST_DEMANDEUR_EMAIL,
      await hashPassword(password, pepper),
      new Date(),
      TEST_DEMANDEUR_NOTE,
    ],
  );
  return result.affectedRows === 1;
}
