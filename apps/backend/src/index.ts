import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import {
  bootstrapTestDemandeur,
  bootstrapValideurs,
  TEST_DEMANDEUR_EMAIL,
} from './auth/bootstrap.js';
import { LocalAuthProvider } from './auth/local-provider.js';
import { ConfigError, loadConfig } from './config.js';
import { createPool, isDbReachable } from './db/pool.js';
import {
  BrevoEmailNotifier,
  ConsoleEmailNotifier,
  type EmailNotifier,
  loggedNotifier,
  SmtpEmailNotifier,
} from './email.js';
import { emailHooks } from './notifications.js';
import { GeminiProvider } from './jasper/llm.js';
import { createLogger } from './logger.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.nodeEnv);
  const pool = createPool(config.db);

  if (await isDbReachable(pool)) {
    for (const email of await bootstrapValideurs(pool, config.auth.bootstrapValideurs)) {
      logger.info(
        `Valideur ${email} créé sans mot de passe : utiliser « Mot de passe oublié » (docs/bootstrap.md)`,
      );
    }
    const { testDemandeurPassword, pepper } = config.auth;
    if (await bootstrapTestDemandeur(pool, testDemandeurPassword, pepper)) {
      logger.warn(`Compte de test ${TEST_DEMANDEUR_EMAIL} créé : à purger avant la production`);
    }
  } else {
    logger.warn(
      { host: config.db.host, port: config.db.port },
      'MySQL unreachable — is mysqld running in its PowerShell window? (see docs/mysql-bootstrap.md)',
    );
  }

  let sender: EmailNotifier = new ConsoleEmailNotifier(logger);
  const { smtp, brevo } = config;
  if (brevo) {
    sender = new BrevoEmailNotifier(brevo);
    logger.info(`Mails envoyés par Brevo (API HTTPS) depuis ${brevo.sender}`);
  } else if (smtp) {
    const smtpNotifier = new SmtpEmailNotifier(smtp);
    sender = smtpNotifier;
    // A wrong app password shows up at boot, not at the first mail.
    smtpNotifier.verify().then(
      () => {
        logger.info(`Mails envoyés par SMTP (${smtp.host}) depuis ${smtp.user}`);
      },
      (err: unknown) => {
        logger.error({ err }, 'SMTP : connexion ou identifiants refusés, aucun mail ne partira');
      },
    );
  } else {
    logger.info('Mails affichés dans cette console : SMTP_USER est vide (docs/email.md)');
  }
  const notifier = loggedNotifier(sender, logger);
  const authProvider = new LocalAuthProvider({
    pool,
    notifier,
    appBaseUrl: config.auth.appBaseUrl,
    pepper: config.auth.pepper,
  });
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
  const app = createApp({
    pool,
    logger,
    authProvider,
    llmProvider,
    notifier,
    hooks: emailHooks({ pool, notifier, appBaseUrl: config.auth.appBaseUrl, logger }),
    sessionSecret: config.auth.sessionSecret,
    // apps/frontend/dist, same depth from src/ and dist/; Vite serves it in development.
    ...(config.nodeEnv === 'production' && {
      staticDir: fileURLToPath(new URL('../../frontend/dist/', import.meta.url)),
    }),
  });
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
