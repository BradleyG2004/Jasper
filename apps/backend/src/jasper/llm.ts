/**
 * LLM abstraction for Jasper. The router only talks to `LLMProvider`: moving to Mistral
 * on-prem or Azure OpenAI means writing another implementation, not touching the router.
 */
import { z } from 'zod';

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
  /** Provider call id, echoed back with the result when present. */
  id?: string;
  /** Opaque provider data that must be sent back with the call (Gemini thought signature). */
  signature?: string;
}

export type ChatPart =
  | { kind: 'text'; text: string }
  | { kind: 'tool_call'; call: ToolCall }
  | { kind: 'tool_result'; name: string; callId?: string; result: Record<string, unknown> };

export interface ChatTurn {
  role: 'user' | 'model';
  parts: ChatPart[];
}

/** JSON Schema subset understood by every function-calling API (OpenAPI 3 style). */
export interface JsonSchema {
  type: 'object' | 'string' | 'integer' | 'number' | 'boolean' | 'array';
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: string[];
  format?: string;
  minimum?: number;
  maximum?: number;
}

export interface ToolDeclaration {
  name: string;
  description: string;
  parameters: JsonSchema;
}

export interface GenerateRequest {
  system: string;
  turns: readonly ChatTurn[];
  tools: readonly ToolDeclaration[];
  signal?: AbortSignal;
}

export type LLMEvent = { type: 'text'; delta: string } | { type: 'tool_call'; call: ToolCall };

export interface LLMStream {
  /** Model that accepted the request (after any fallback). */
  model: string;
  events: AsyncIterable<LLMEvent>;
}

export interface LLMProvider {
  readonly name: string;
  /** False when credentials are missing: callers can answer "unavailable" without a call. */
  isConfigured(): boolean;
  /** Resolves once a model accepted the request; mid-stream failures surface while iterating. */
  stream(request: GenerateRequest): Promise<LLMStream>;
}

export type LLMErrorCode = 'not_configured' | 'unavailable' | 'invalid_response';

export class LLMError extends Error {
  override readonly name = 'LLMError';

  constructor(
    readonly code: LLMErrorCode,
    message: string,
    readonly retryable: boolean,
    readonly status?: number,
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Server-sent events reader (shared by any HTTP streaming provider)
// ---------------------------------------------------------------------------

const EVENT_BOUNDARY = /\r?\n\r?\n/;

function dataOf(block: string): string {
  return block
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n');
}

/** Yields the `data:` payload of each SSE event of a byte stream. */
export async function* readSseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const bytes of body) {
    buffer += decoder.decode(bytes, { stream: true });
    let match = EVENT_BOUNDARY.exec(buffer);
    while (match) {
      const data = dataOf(buffer.slice(0, match.index));
      buffer = buffer.slice(match.index + match[0].length);
      if (data !== '') yield data;
      match = EVENT_BOUNDARY.exec(buffer);
    }
  }
  const rest = dataOf(buffer + decoder.decode());
  if (rest !== '') yield rest;
}

// ---------------------------------------------------------------------------
// Google Gemini (REST, native fetch, no SDK)
// ---------------------------------------------------------------------------

/**
 * Statuses that move to the next model of the ladder: quota / overload (429, 503), and
 * 404 for a model retired or not opened to this key (a stale ladder must not break Jasper).
 */
const FALLBACK_STATUSES = new Set([404, 429, 503]);
/** Finish reasons that mean "no usable answer". */
const BLOCKING_FINISH_REASONS = new Set([
  'SAFETY',
  'PROHIBITED_CONTENT',
  'BLOCKLIST',
  'SPII',
  'MALFORMED_FUNCTION_CALL',
]);
/** Pseudo status reported to `onFallback` when the request failed before any HTTP answer. */
const NETWORK_ERROR = 0;
const MODEL_NAME = /^[a-z0-9][a-z0-9.-]*$/;
const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

const geminiPartSchema = z.object({
  text: z.string().optional(),
  thought: z.boolean().optional(),
  thoughtSignature: z.string().optional(),
  functionCall: z
    .object({
      id: z.string().optional(),
      name: z.string(),
      args: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
});

const geminiChunkSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({ parts: z.array(geminiPartSchema).optional() }).optional(),
        finishReason: z.string().optional(),
      }),
    )
    .optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
});

const geminiErrorSchema = z.object({ error: z.object({ message: z.string() }) });

type GeminiPart = z.infer<typeof geminiPartSchema>;

export interface GeminiOptions {
  /** `null` keeps the provider constructible; the first request then fails with `not_configured`. */
  apiKey: string | null;
  /** Fallback ladder, tried in order on HTTP 404 / 429 / 503 or a network failure. */
  models: readonly string[];
  fetch?: typeof fetch;
  baseUrl?: string;
  /** Max wait for the response headers before moving to the next model (default 15 s). */
  headersTimeoutMs?: number;
  /** Max duration of a whole streamed answer (default 90 s). */
  streamTimeoutMs?: number;
  /** How long a model that answered 429 / 503 / network error is set aside (default 60 s). */
  cooldownMs?: number;
  now?: () => number;
  onFallback?: (model: string, status: number) => void;
}

function toGeminiPart(part: ChatPart): Record<string, unknown> {
  switch (part.kind) {
    case 'text':
      return { text: part.text };
    case 'tool_call':
      return {
        functionCall: {
          name: part.call.name,
          args: part.call.args,
          ...(part.call.id !== undefined && { id: part.call.id }),
        },
        ...(part.call.signature !== undefined && { thoughtSignature: part.call.signature }),
      };
    case 'tool_result':
      return {
        functionResponse: {
          name: part.name,
          response: part.result,
          ...(part.callId !== undefined && { id: part.callId }),
        },
      };
  }
}

export function toGeminiBody(request: GenerateRequest): Record<string, unknown> {
  return {
    systemInstruction: { parts: [{ text: request.system }] },
    contents: request.turns.map((turn) => ({
      role: turn.role,
      parts: turn.parts.map(toGeminiPart),
    })),
    ...(request.tools.length > 0 && { tools: [{ functionDeclarations: request.tools }] }),
  };
}

function toEvents(part: GeminiPart): LLMEvent[] {
  if (part.functionCall) {
    const { id, name, args } = part.functionCall;
    const call: ToolCall = {
      name,
      args: args ?? {},
      ...(id !== undefined && { id }),
      ...(part.thoughtSignature !== undefined && { signature: part.thoughtSignature }),
    };
    return [{ type: 'tool_call', call }];
  }
  if (part.text !== undefined && part.text !== '' && part.thought !== true) {
    return [{ type: 'text', delta: part.text }];
  }
  return [];
}

function parseChunk(data: string): z.infer<typeof geminiChunkSchema> {
  try {
    return geminiChunkSchema.parse(JSON.parse(data));
  } catch {
    throw new LLMError('invalid_response', 'Réponse Gemini illisible', true);
  }
}

async function* geminiEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<LLMEvent> {
  for await (const data of readSseData(body)) {
    const chunk = parseChunk(data);
    const blockReason = chunk.promptFeedback?.blockReason;
    if (blockReason !== undefined) {
      throw new LLMError('invalid_response', `Requête refusée par Gemini (${blockReason})`, false);
    }
    for (const candidate of chunk.candidates ?? []) {
      for (const part of candidate.content?.parts ?? []) yield* toEvents(part);
      const reason = candidate.finishReason;
      if (reason !== undefined && BLOCKING_FINISH_REASONS.has(reason)) {
        throw new LLMError('invalid_response', `Réponse Gemini interrompue (${reason})`, true);
      }
    }
  }
}

function errorDetail(raw: string, fallback: string): string {
  try {
    const parsed = geminiErrorSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data.error.message.slice(0, 200);
  } catch {
    // Not JSON (proxy page, empty body…): fall back to the status text.
  }
  return fallback;
}

async function httpError(response: Response, model: string): Promise<LLMError> {
  const raw = await response.text().catch(() => '');
  const detail = errorDetail(raw, response.statusText || `HTTP ${response.status}`);
  const keyRejected = response.status === 401 || response.status === 403 || /api key/i.test(detail);
  return keyRejected
    ? new LLMError(
        'not_configured',
        `Clé GEMINI_API_KEY refusée : ${detail}`,
        false,
        response.status,
      )
    : new LLMError('unavailable', `Gemini ${model} : ${detail}`, false, response.status);
}

export class GeminiProvider implements LLMProvider {
  readonly name = 'Gemini';
  private readonly apiKey: string | null;
  private readonly models: readonly string[];
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;
  private readonly headersTimeoutMs: number;
  private readonly streamTimeoutMs: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;
  private readonly onFallback: ((model: string, status: number) => void) | undefined;
  /** Models answering 404 (retired / not opened to this key): skipped until restart. */
  private readonly retired = new Set<string>();
  /** Models recently saturated or unreachable → time when they may be tried again. */
  private readonly coolingUntil = new Map<string, number>();

  constructor(options: GeminiOptions) {
    if (options.models.length === 0) throw new Error('GeminiProvider needs at least one model');
    const invalid = options.models.find((model) => !MODEL_NAME.test(model));
    if (invalid !== undefined) throw new Error(`Invalid Gemini model name: "${invalid}"`);
    this.apiKey = options.apiKey;
    this.models = options.models;
    this.fetchImpl = options.fetch ?? fetch;
    this.baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
    this.headersTimeoutMs = options.headersTimeoutMs ?? 15_000;
    this.streamTimeoutMs = options.streamTimeoutMs ?? 90_000;
    this.cooldownMs = options.cooldownMs ?? 60_000;
    this.now = options.now ?? Date.now;
    this.onFallback = options.onFallback;
  }

  isConfigured(): boolean {
    return this.apiKey !== null && this.apiKey !== '';
  }

  /**
   * Ladder order, minus retired models; models cooling down go last instead of first, so
   * a saturated head does not cost a round trip on every request.
   */
  private candidates(): string[] {
    const now = this.now();
    const alive = this.models.filter((model) => !this.retired.has(model));
    const ready = alive.filter((model) => (this.coolingUntil.get(model) ?? 0) <= now);
    return [...ready, ...alive.filter((model) => !ready.includes(model))];
  }

  async stream(request: GenerateRequest): Promise<LLMStream> {
    const apiKey = this.apiKey;
    if (apiKey === null || apiKey === '') {
      throw new LLMError('not_configured', 'GEMINI_API_KEY non configurée', false);
    }
    const body = JSON.stringify(toGeminiBody(request));
    let lastStatus = NETWORK_ERROR;
    for (const model of this.candidates()) {
      const response = await this.post(model, apiKey, body, request.signal);
      if (response?.ok && response.body) {
        this.coolingUntil.delete(model);
        return { model, events: geminiEvents(response.body) };
      }
      if (response && !FALLBACK_STATUSES.has(response.status)) {
        throw await httpError(response, model);
      }
      await response?.body?.cancel();
      lastStatus = response?.status ?? NETWORK_ERROR;
      if (lastStatus === 404) this.retired.add(model);
      else this.coolingUntil.set(model, this.now() + this.cooldownMs);
      this.onFallback?.(model, lastStatus);
    }
    throw new LLMError(
      'unavailable',
      lastStatus === NETWORK_ERROR
        ? 'Gemini injoignable (erreur réseau sur tous les modèles)'
        : `Tous les modèles Gemini sont indisponibles (dernier statut HTTP ${lastStatus})`,
      true,
      lastStatus || undefined,
    );
  }

  /** `null` on a network failure or a headers timeout: the ladder moves on. */
  private async post(
    model: string,
    apiKey: string,
    body: string,
    signal: AbortSignal | undefined,
  ): Promise<Response | null> {
    const headers = new AbortController();
    const timer = setTimeout(() => {
      headers.abort();
    }, this.headersTimeoutMs);
    const signals = [headers.signal, AbortSignal.timeout(this.streamTimeoutMs)];
    if (signal) signals.push(signal);
    try {
      return await this.fetchImpl(`${this.baseUrl}/models/${model}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body,
        signal: AbortSignal.any(signals),
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
