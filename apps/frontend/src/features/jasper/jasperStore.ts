/**
 * Jasper client state: useReducer + context (no Zustand/Redux). Conversations live in
 * memory for the tab only; the server keeps its own copy for the session.
 */
import type { JasperDraftKind, JasperDraftPreview, JasperEvent } from '@eenv/shared';
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useMemo,
  useReducer,
  type ReactNode,
} from 'react';
import { toast } from '@/components/ui/toast';
import { csrfHeader, readErrorMessage } from '@/lib/api';
import { readJasperEvents } from './sseClient';

export const MAX_MESSAGE_LENGTH = 500;

export interface ToolStep {
  tool: string;
  args: Record<string, unknown>;
  count?: number;
}

export type AssistantBlock =
  | { kind: 'text'; text: string }
  | { kind: 'tool'; step: ToolStep }
  | {
      kind: 'draft';
      actionId: string;
      draftKind: JasperDraftKind;
      occupationId: string | null;
      preview: JasperDraftPreview;
      dismissed: boolean;
    };

export type JasperMessage =
  | { id: string; role: 'user'; text: string }
  | {
      id: string;
      role: 'assistant';
      blocks: AssistantBlock[];
      status: 'streaming' | 'done' | 'error';
    };

export interface JasperState {
  isOpen: boolean;
  isStreaming: boolean;
  activeConversationId: string;
  conversations: Map<string, JasperMessage[]>;
  /** Model that produced the last answer (badge). */
  model: string | null;
  /** Occupations to pulse; `nonce` restarts the animation for repeated ids. */
  highlight: { ids: string[]; nonce: number } | null;
}

type Action =
  | { type: 'open' }
  | { type: 'close' }
  | { type: 'send'; text: string; userId: string; assistantId: string }
  | { type: 'event'; event: JasperEvent }
  | { type: 'end'; failed: boolean }
  | { type: 'dismissDraft'; actionId: string };

function newId(): string {
  return crypto.randomUUID();
}

const INITIAL_STATE: JasperState = {
  isOpen: false,
  isStreaming: false,
  activeConversationId: newId(),
  conversations: new Map(),
  model: null,
  highlight: null,
};

function activeMessages(state: JasperState): JasperMessage[] {
  return state.conversations.get(state.activeConversationId) ?? [];
}

function withMessages(state: JasperState, messages: JasperMessage[]): JasperState {
  const conversations = new Map(state.conversations);
  conversations.set(state.activeConversationId, messages);
  return { ...state, conversations };
}

/** Applies `update` to the blocks of the assistant message being streamed. */
function updateBlocks(
  state: JasperState,
  update: (blocks: AssistantBlock[]) => AssistantBlock[],
): JasperState {
  const messages = activeMessages(state);
  const last = messages.at(-1);
  if (last?.role !== 'assistant') return state;
  return withMessages(state, [...messages.slice(0, -1), { ...last, blocks: update(last.blocks) }]);
}

function finish(state: JasperState, status: 'done' | 'error'): JasperState {
  const messages = activeMessages(state);
  const last = messages.at(-1);
  const next = { ...state, isStreaming: false };
  if (last?.role !== 'assistant' || last.status !== 'streaming') return next;
  return withMessages(next, [...messages.slice(0, -1), { ...last, status }]);
}

function appendText(blocks: AssistantBlock[], delta: string): AssistantBlock[] {
  const last = blocks.at(-1);
  if (last?.kind === 'text') return [...blocks.slice(0, -1), { ...last, text: last.text + delta }];
  return [...blocks, { kind: 'text', text: delta }];
}

function setToolCount(blocks: AssistantBlock[], tool: string, count: number): AssistantBlock[] {
  const index = blocks.findLastIndex(
    (b) => b.kind === 'tool' && b.step.tool === tool && b.step.count === undefined,
  );
  const block = blocks[index];
  if (block?.kind !== 'tool') return blocks;
  return blocks.with(index, { ...block, step: { ...block.step, count } });
}

function applyEvent(state: JasperState, event: JasperEvent): JasperState {
  switch (event.type) {
    case 'started':
    case 'thinking':
      return state;
    case 'tool_call':
      return updateBlocks(state, (b) => [
        ...b,
        { kind: 'tool', step: { tool: event.tool, args: event.args } },
      ]);
    case 'tool_result':
      return updateBlocks(state, (b) => setToolCount(b, event.tool, event.count));
    case 'text_chunk':
      return updateBlocks(state, (b) => appendText(b, event.delta));
    case 'draft_action':
      return updateBlocks(state, (b) => [
        ...b,
        {
          kind: 'draft',
          actionId: event.action_id,
          draftKind: event.kind,
          occupationId: event.occupation_id,
          preview: event.preview,
          dismissed: false,
        },
      ]);
    case 'highlight_cells':
      return {
        ...state,
        highlight: { ids: event.occupation_ids, nonce: (state.highlight?.nonce ?? 0) + 1 },
      };
    case 'done':
      return { ...finish(state, 'done'), model: event.model ?? state.model };
    case 'error':
      return finish(state, 'error');
  }
}

function reducer(state: JasperState, action: Action): JasperState {
  switch (action.type) {
    case 'open':
      return { ...state, isOpen: true };
    case 'close':
      return { ...state, isOpen: false };
    case 'send':
      return {
        ...withMessages(state, [
          ...activeMessages(state),
          { id: action.userId, role: 'user', text: action.text },
          { id: action.assistantId, role: 'assistant', blocks: [], status: 'streaming' },
        ]),
        isStreaming: true,
      };
    case 'event':
      return applyEvent(state, action.event);
    case 'end':
      return state.isStreaming ? finish(state, action.failed ? 'error' : 'done') : state;
    case 'dismissDraft':
      return updateAllDrafts(state, action.actionId);
  }
}

function updateAllDrafts(state: JasperState, actionId: string): JasperState {
  const messages = activeMessages(state).map((message) =>
    message.role === 'assistant'
      ? {
          ...message,
          blocks: message.blocks.map((block) =>
            block.kind === 'draft' && block.actionId === actionId
              ? { ...block, dismissed: true }
              : block,
          ),
        }
      : message,
  );
  return withMessages(state, messages);
}

let sessionIdCache: string | null = null;

/** One id per browser tab: scopes the server-side rate limit, aliases and drafts. */
function tabSessionId(): string {
  if (sessionIdCache !== null) return sessionIdCache;
  sessionIdCache = readTabSessionId();
  return sessionIdCache;
}

function readTabSessionId(): string {
  const key = 'eenv-jasper-session';
  try {
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const id = newId();
    sessionStorage.setItem(key, id);
    return id;
  } catch {
    return newId();
  }
}

export interface JasperContextValue {
  state: JasperState;
  messages: JasperMessage[];
  open: () => void;
  close: () => void;
  send: (text: string) => Promise<void>;
  dismissDraft: (actionId: string) => void;
}

const JasperContext = createContext<JasperContextValue | null>(null);

export function JasperProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);
  const { isStreaming, activeConversationId } = state;

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim().slice(0, MAX_MESSAGE_LENGTH);
      if (text === '' || isStreaming) return;
      dispatch({ type: 'send', text, userId: newId(), assistantId: newId() });
      let failed = false;
      try {
        const res = await fetch('/api/jasper/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
            ...csrfHeader(),
          },
          body: JSON.stringify({
            session_id: tabSessionId(),
            message: text,
            conversation_id: activeConversationId,
          }),
        });
        if (!res.ok || !res.body) {
          failed = true;
          toast(await readErrorMessage(res), 'error');
          return;
        }
        for await (const event of readJasperEvents(res.body)) {
          dispatch({ type: 'event', event });
          if (event.type === 'error') {
            failed = true;
            toast(event.message, 'error');
          }
        }
      } catch {
        failed = true;
        toast('Jasper injoignable : l’API est-elle lancée ?', 'error');
      } finally {
        dispatch({ type: 'end', failed });
      }
    },
    [isStreaming, activeConversationId],
  );

  const value = useMemo<JasperContextValue>(
    () => ({
      state,
      messages: activeMessages(state),
      open: () => {
        dispatch({ type: 'open' });
      },
      close: () => {
        dispatch({ type: 'close' });
      },
      send,
      dismissDraft: (actionId) => {
        dispatch({ type: 'dismissDraft', actionId });
      },
    }),
    [state, send],
  );

  return createElement(JasperContext.Provider, { value }, children);
}

export function useJasper(): JasperContextValue {
  const value = useContext(JasperContext);
  if (!value) throw new Error('useJasper must be used inside <JasperProvider>');
  return value;
}
