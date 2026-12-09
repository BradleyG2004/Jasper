/**
 * POST /api/jasper/chat — streams a Jasper answer as server-sent events.
 * Guards: body validation, 10 messages / user / minute, JSONL debug log per session.
 */
import { randomUUID } from 'node:crypto';
import { appendFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Router, type Response } from 'express';
import type { Pool } from 'mysql2/promise';
import type { Logger } from 'pino';
import { z } from 'zod';
import type { JasperEvent } from '@eenv/shared';
import { HttpError } from '../http/errors.js';
import { LLMError, type LLMProvider } from './llm.js';
import { JasperSessionStore, runJasperTurn, type JasperLogEntry } from './router.js';

const MAX_MESSAGE_LENGTH = 500;
export const RATE_LIMIT = { messages: 10, windowMs: 60_000 };
// Same depth from src/jasper and dist/jasper: <repo>/data/jasper/
const LOG_DIR = fileURLToPath(new URL('../../../../data/jasper/', import.meta.url));

// Session ids become file names: a strict charset rules out any path traversal.
const sessionId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, 'session_id invalide');

const chatBody = z.object({
  session_id: sessionId,
  message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
  conversation_id: sessionId.optional(),
});

/** Sliding-window counter, in memory (single API process, no Redis). */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(private readonly limit = RATE_LIMIT) {}

  /** Records a hit; returns the seconds to wait when over the limit, otherwise 0. */
  hit(key: string, now = Date.now()): number {
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.limit.windowMs);
    const oldest = recent[0];
    if (recent.length >= this.limit.messages && oldest !== undefined) {
      this.hits.set(key, recent);
      return Math.ceil((oldest + this.limit.windowMs - now) / 1000);
    }
    recent.push(now);
    this.hits.set(key, recent);
    return 0;
  }
}

function jsonlLogger(session: string, conversation: string, logger: Logger) {
  const file = `${LOG_DIR}${session}.jsonl`;
  let ready: Promise<unknown> = mkdir(LOG_DIR, { recursive: true });
  return (entry: JasperLogEntry): void => {
    const line = `${JSON.stringify({ ts: new Date().toISOString(), conversation, ...entry })}\n`;
    ready = ready
      .then(() => appendFile(file, line, 'utf8'))
      .catch((err: unknown) => {
        logger.warn({ err }, 'cannot write Jasper log');
      });
  };
}

function openStream(res: Response): (event: JasperEvent) => void {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  return (event) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
  };
}

function errorEvent(err: unknown): Extract<JasperEvent, { type: 'error' }> {
  if (err instanceof LLMError) {
    return {
      type: 'error',
      code: 'llm_unavailable',
      message: `Jasper indisponible : ${err.message}`,
      retryable: err.retryable,
    };
  }
  return {
    type: 'error',
    code: 'llm_unavailable',
    message: 'Jasper a rencontré une erreur inattendue.',
    retryable: true,
  };
}

export interface JasperRouteDeps {
  pool: Pool;
  provider: LLMProvider;
  logger: Logger;
  sessions?: JasperSessionStore;
  rateLimiter?: RateLimiter;
}

export function jasperRouter({
  pool,
  provider,
  logger,
  sessions = new JasperSessionStore(),
  rateLimiter = new RateLimiter(),
}: JasperRouteDeps): Router {
  const router = Router();

  router.post('/jasper/chat', async (req, res) => {
    const parsed = chatBody.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, 'invalid_query', 'Message invalide', z.treeifyError(parsed.error));
    }
    // Mounted behind authenticate(): the user is always set here.
    const user = req.user;
    if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Authentication required');
    const { session_id: session, message } = parsed.data;
    const conversationId = parsed.data.conversation_id ?? randomUUID();

    // Non-streamed fallback: nothing can be answered, say so before opening the stream.
    if (!provider.isConfigured()) {
      throw new HttpError(
        502,
        'llm_unavailable',
        'Jasper indisponible : GEMINI_API_KEY non configurée',
      );
    }

    const emit = openStream(res);
    emit({ type: 'started', conversation_id: conversationId });
    // Per user, not per session_id: the client picks session ids, so a fresh id per request
    // would bypass the limit, and the counter map stays bounded by the number of users.
    const wait = rateLimiter.hit(user.upn);
    if (wait > 0) {
      emit({
        type: 'error',
        code: 'rate_limit',
        message: `Trop de messages, patiente ${wait}s`,
        retryable: true,
      });
      res.end();
      return;
    }

    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) abort.abort();
    });
    const log = jsonlLogger(session, conversationId, logger);
    const started = Date.now();
    try {
      await runJasperTurn(
        { provider, pool, log, logger: req.log },
        {
          session: sessions.get(session),
          conversationId,
          message,
          emit,
          signal: abort.signal,
        },
      );
      log({ event: 'done', ms: Date.now() - started });
    } catch (err) {
      if (!abort.signal.aborted) {
        const event = errorEvent(err);
        if (!(err instanceof LLMError)) req.log.error({ err }, 'Jasper turn failed');
        log({ event: 'error', code: event.code, message: event.message, ms: Date.now() - started });
        emit(event);
      }
    } finally {
      res.end();
    }
  });

  return router;
}
