import { createApp } from './app.js';
import { MockAuthProvider } from './auth/MockAuthProvider.js';
import { ConfigError, loadConfig } from './config.js';
import { createPool, isDbReachable } from './db/pool.js';
import { createLogger } from './logger.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.nodeEnv);
  const pool = createPool(config.db);

  if (!(await isDbReachable(pool))) {
    logger.warn(
      { host: config.db.host, port: config.db.port },
      'MySQL unreachable — is mysqld running in its PowerShell window? (see docs/mysql-bootstrap.md)',
    );
  }

  const authProvider = new MockAuthProvider(config.mockAuthDefaultRole);
  const app = createApp({ pool, logger, authProvider });
  const server = app.listen(config.port, () => {
    logger.info(`API listening on http://localhost:${config.port} (auth: ${authProvider.name})`);
  });

  const shutdown = (signal: string): void => {
    logger.info(`${signal} received, shutting down`);
    server.close(() => void pool.end().finally(() => process.exit(0)));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

main().catch((err: unknown) => {
  if (err instanceof ConfigError) {
    console.error(`\n✖ ${err.message}\n`);
  } else {
    console.error(err);
  }
  process.exit(1);
});
