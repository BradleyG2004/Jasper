import { createApp } from './app.js';
import { MockAuthProvider } from './auth/MockAuthProvider.js';
import { ConfigError, loadConfig } from './config.js';
import { createPool, isDbReachable } from './db/pool.js';
import { GeminiProvider } from './jasper/llm.js';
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
  const llmProvider = new GeminiProvider({
    apiKey: config.jasper.geminiApiKey,
    models: config.jasper.models,
    onFallback: (model, status) => {
      logger.warn({ model, status }, 'Jasper: Gemini model unavailable, trying the next one');
    },
  });
  if (!llmProvider.isConfigured()) {
    logger.warn('Jasper disabled: GEMINI_API_KEY is not set (the calendar works without it)');
  }
  const app = createApp({ pool, logger, authProvider, llmProvider });
  // Loopback only: mock auth trusts client headers and Jasper spends the Gemini quota, so
  // the API must never be reachable from the network.
  const server = app.listen(config.port, '127.0.0.1', () => {
    logger.info(`API listening on http://127.0.0.1:${config.port} (auth: ${authProvider.name})`);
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
