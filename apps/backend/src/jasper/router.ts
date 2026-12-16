/**
 * Jasper orchestration: one user message → LLM rounds with tool use → SSE-ready events.
 * Reads run for real, drafts are collected without being executed, and every outgoing
 * piece of text goes through the session scrubber first.
 */
import type { Pool } from 'mysql2/promise';
import type { Logger } from 'pino';
import type { JasperEvent, RequestOptionKind, Role } from '@eenv/shared';
import { listEnvironments } from '../modules/environments/environments.repository.js';
import { listOccupationTypes } from '../modules/occupationTypes/occupationTypes.repository.js';
import { listRequestOptions } from '../modules/requestOptions/requestOptions.js';
import type { ChatPart, ChatTurn, GenerateRequest, LLMProvider, ToolCall } from './llm.js';
import { buildSystemPrompt, parisDate } from './prompts.js';
import { Scrubber } from './scrubber.js';
import { executeTool, TOOL_DECLARATIONS, type Catalog } from './tools.js';

/** Rounds allowed to call tools; one more round without tools forces a text answer. */
export const MAX_TOOL_ROUNDS = 4;
const MAX_HISTORY_TURNS = 24;
const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const NO_ANSWER = 'Je n’ai pas réussi à formuler de réponse. Peux-tu reformuler ?';

export interface JasperSession {
  scrubber: Scrubber;
  conversations: Map<string, ChatTurn[]>;
  lastSeen: number;
}

/** Session-scoped memory, RAM only: lost on restart, evicted after 2 h of inactivity. */
export class JasperSessionStore {
  private readonly sessions = new Map<string, JasperSession>();

  get(id: string, now = Date.now()): JasperSession {
    for (const [key, session] of this.sessions) {
      if (now - session.lastSeen > SESSION_TTL_MS) this.sessions.delete(key);
    }
    let session = this.sessions.get(id);
    if (!session) {
      session = {
        scrubber: new Scrubber(),
        conversations: new Map(),
        lastSeen: now,
      };
      this.sessions.set(id, session);
    }
    session.lastSeen = now;
    return session;
  }
}

export type JasperLogEntry = { event: string } & Record<string, unknown>;

export interface TurnDeps {
  provider: LLMProvider;
  pool: Pool;
  log: (entry: JasperLogEntry) => void;
  /** Server console: failures the model only sees as "Lecture en base impossible". */
  logger: Pick<Logger, 'warn'>;
  now?: () => Date;
}

export interface TurnInput {
  session: JasperSession;
  conversationId: string;
  message: string;
  role: Role;
  emit: (event: JasperEvent) => void;
  signal?: AbortSignal;
}

interface RoundResult {
  model: string;
  parts: ChatPart[];
  calls: ToolCall[];
}

async function loadCatalog(pool: Pool): Promise<Catalog> {
  const [environments, types, options] = await Promise.all([
    listEnvironments(pool),
    listOccupationTypes(pool),
    listRequestOptions(pool),
  ]);
  const labels = (kind: RequestOptionKind) =>
    options.filter((o) => o.kind === kind && o.isActive).map((o) => o.label);
  return {
    environments: environments.filter((e) => e.isActive),
    types,
    teams: labels('team'),
    testTypes: labels('test_type'),
  };
}

function isUserMessage(turn: ChatTurn | undefined): boolean {
  return turn?.role === 'user' && turn.parts[0]?.kind === 'text';
}

/** Keeps the tail of the history, starting on a user message (never mid tool exchange). */
function trimmed(turns: ChatTurn[]): ChatTurn[] {
  if (turns.length <= MAX_HISTORY_TURNS) return turns;
  let start = turns.length - MAX_HISTORY_TURNS;
  while (start < turns.length - 1 && !isUserMessage(turns[start])) start++;
  return turns.slice(start);
}

/** One LLM call: streams visible text right away, collects tool calls. */
async function modelRound(
  deps: TurnDeps,
  request: GenerateRequest,
  input: TurnInput,
): Promise<RoundResult> {
  const started = Date.now();
  const stream = await deps.provider.stream(request);
  const restorer = input.session.scrubber.createRestorer();
  const calls: ToolCall[] = [];
  let text = '';
  for await (const event of stream.events) {
    if (event.type === 'text') {
      text += event.delta;
      const visible = restorer.push(event.delta);
      if (visible !== '') input.emit({ type: 'text_chunk', delta: visible });
    } else {
      calls.push(event.call);
      input.emit({ type: 'tool_call', tool: event.call.name, args: event.call.args });
    }
  }
  const rest = restorer.flush();
  if (rest !== '') input.emit({ type: 'text_chunk', delta: rest });
  deps.log({ event: 'llm_round', model: stream.model, ms: Date.now() - started, text, calls });

  const parts: ChatPart[] = [
    ...(text !== '' ? [{ kind: 'text' as const, text }] : []),
    ...calls.map((call) => ({ kind: 'tool_call' as const, call })),
  ];
  return { model: stream.model, parts, calls };
}

/** Runs the tools of one round; returns the parts answering each call. */
async function runTools(
  deps: TurnDeps,
  input: TurnInput,
  calls: readonly ToolCall[],
  context: { catalog: Catalog; today: string; highlights: Set<string> },
): Promise<ChatPart[]> {
  const responses: ChatPart[] = [];
  for (const call of calls) {
    const started = Date.now();
    const outcome = await executeTool(call.name, call.args, {
      pool: deps.pool,
      scrubber: input.session.scrubber,
      catalog: context.catalog,
      today: context.today,
      role: input.role,
    });
    const count = outcome.kind === 'read' ? outcome.count : outcome.kind === 'draft' ? 1 : 0;
    input.emit({ type: 'tool_result', tool: call.name, count });
    if (outcome.kind === 'read') outcome.occupationIds.forEach((id) => context.highlights.add(id));
    if (outcome.kind === 'error' && outcome.internal !== undefined) {
      deps.logger.warn({ tool: call.name, err: outcome.internal }, 'Jasper tool failed');
    }
    if (outcome.kind === 'draft') {
      const { draft } = outcome;
      input.emit({
        type: 'draft_action',
        action_id: draft.id,
        kind: draft.kind,
        occupation_id: draft.occupationId,
        preview: draft.preview,
      });
    }
    deps.log({
      event: 'tool',
      tool: call.name,
      args: call.args,
      outcome,
      ms: Date.now() - started,
    });
    responses.push({
      kind: 'tool_result',
      name: call.name,
      result: outcome.result,
      ...(call.id !== undefined && { callId: call.id }),
    });
  }
  return responses;
}

/**
 * Handles one user message. On failure the conversation is rolled back to its previous
 * state (no dangling user turn) and the error is rethrown for the route to report.
 */
export async function runJasperTurn(deps: TurnDeps, input: TurnInput): Promise<void> {
  const { session, conversationId } = input;
  const turns = session.conversations.get(conversationId) ?? [];
  session.conversations.set(conversationId, turns);
  const checkpoint = turns.length;
  const now = deps.now?.() ?? new Date();

  try {
    input.emit({ type: 'thinking' });
    const catalog = await loadCatalog(deps.pool);
    const system = buildSystemPrompt({ now, ...catalog });
    const userText = session.scrubber.scrubText(input.message);
    turns.push({ role: 'user', parts: [{ kind: 'text', text: userText }] });
    deps.log({ event: 'user', text: userText });

    const context = { catalog, today: parisDate(now), highlights: new Set<string>() };
    let model: string | undefined;
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const result = await modelRound(
        deps,
        {
          system,
          turns: trimmed(turns),
          tools: round < MAX_TOOL_ROUNDS ? TOOL_DECLARATIONS : [],
          ...(input.signal && { signal: input.signal }),
        },
        input,
      );
      model = result.model;
      // The last round offers no tools: a call anyway is dropped, never run nor stored.
      const lastRound = round === MAX_TOOL_ROUNDS;
      const parts = lastRound ? result.parts.filter((p) => p.kind === 'text') : result.parts;
      const calls = lastRound ? [] : result.calls;
      if (parts.length === 0) {
        input.emit({ type: 'text_chunk', delta: NO_ANSWER });
        turns.push({ role: 'model', parts: [{ kind: 'text', text: NO_ANSWER }] });
        break;
      }
      turns.push({ role: 'model', parts });
      if (calls.length === 0) break;
      turns.push({ role: 'user', parts: await runTools(deps, input, calls, context) });
    }

    if (context.highlights.size > 0) {
      input.emit({ type: 'highlight_cells', occupation_ids: [...context.highlights] });
    }
    turns.splice(0, turns.length - trimmed(turns).length);
    input.emit({ type: 'done', ...(model !== undefined && { model }) });
  } catch (err) {
    turns.length = checkpoint;
    throw err;
  }
}
