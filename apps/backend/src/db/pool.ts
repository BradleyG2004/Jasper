import mysql, { type Pool } from 'mysql2/promise';
import type { DbConfig } from '../config.js';

/** One pool per process, created at boot. DATETIME columns are read/written as UTC `Date`s. */
export function createPool(db: DbConfig): Pool {
  return mysql.createPool({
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
  });
}

export async function isDbReachable(pool: Pool): Promise<boolean> {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
