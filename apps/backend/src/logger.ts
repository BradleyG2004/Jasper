import { pino, type Logger } from 'pino';
import type { AppConfig } from './config.js';

export function createLogger(nodeEnv: AppConfig['nodeEnv']): Logger {
  const isDev = nodeEnv === 'development';
  return pino({
    level: isDev ? 'debug' : 'info',
    redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
    ...(isDev && {
      transport: { target: 'pino-pretty', options: { translateTime: 'SYS:HH:MM:ss' } },
    }),
  });
}
