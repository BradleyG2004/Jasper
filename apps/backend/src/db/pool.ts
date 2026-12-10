import type { PoolConnection as CoreConnection } from 'mysql2';
import mysql, { type Pool } from 'mysql2/promise';
import type { DbConfig } from '../config.js';

/**
 * Session time zone of every connection. `timezone: 'Z'` only tells the driver to read and
 * write Dates as UTC; without this, CURRENT_TIMESTAMP defaults (created_at...) would be
 * written in the server's local time and read back shifted.
 */
export const UTC_SESSION = "SET time_zone = '+00:00'";

/** Verified TLS (the server certificate must chain to a public CA), or none. */
export const tlsOptions = (db: DbConfig) =>
  db.ssl ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } } : {};

/** One pool per process, created at boot. DATETIME columns are read/written as UTC `Date`s. */
export function createPool(db: DbConfig): Pool {
  const pool = mysql.createPool({
    host: db.host,
    port: db.port,
    user: db.user,
    password: db.password,
    database: db.database,
    connectionLimit: db.connectionLimit,
    waitForConnections: true,
    charset: 'utf8mb4',
    timezone: 'Z',
    dateStrings: false,
    ...tlsOptions(db),
  });
  // Queued before any other command of the new connection. mysql2 passes the callback-style
  // connection to this event, whatever the promise typings say.
  pool.on('connection', (connection) => {
    (connection as unknown as CoreConnection).query(UTC_SESSION);
  });
  return pool;
}

export async function isDbReachable(pool: Pool): Promise<boolean> {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
