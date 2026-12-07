import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GeminiProvider, LLMError, type GenerateRequest, type LLMEvent } from './llm.js';

const LADDER = ['model-a', 'model-b', 'model-c'];
const REQUEST: GenerateRequest = {
  system: 'system',
  tools: [],
  turns: [{ role: 'user', parts: [{ kind: 'text', text: 'Bonjour' }] }],
};

/** SSE body cut into arbitrary chunks, to exercise boundaries falling mid-event. */
function sseResponse(events: unknown[], chunkSize = 7): Response {
  const raw = events.map((event) => `data: ${JSON.stringify(event)}\r\n\r\n`).join('');
  const bytes = new TextEncoder().encode(raw);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += chunkSize) {
        controller.enqueue(bytes.slice(i, i + chunkSize));
      }
      controller.close();
    },
  });
  return new Response(stream, { status: 200 });
}

const OK_EVENTS = [{ candidates: [{ content: { parts: [{ text: 'Salut' }] } }] }];

interface Call {
  model: string;
  apiKey: string | null;
}

/** Fake fetch answering, per model, a status code, a network error or an SSE stream. */
function fakeFetch(plan: Record<string, number | 'network' | unknown[]>) {
  const calls: Call[] = [];
  const impl = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : input.toString();
    const model = /models\/([^:]+):/.exec(url)?.[1] ?? '?';
    calls.push({ model, apiKey: new Headers(init?.headers).get('x-goog-api-key') });
    const step = plan[model];
    if (step === 'network') return Promise.reject(new TypeError('fetch failed'));
    if (typeof step === 'number') {
      const body = JSON.stringify({ error: { message: `status ${step}` } });
      return Promise.resolve(new Response(body, { status: step }));
    }
    return Promise.resolve(sseResponse(Array.isArray(step) ? step : OK_EVENTS));
  };
  return { calls, fetch: impl };
}

function provider(fetchImpl: typeof fetch, onFallback?: (model: string, status: number) => void) {
  return new GeminiProvider({
    apiKey: 'test-key',
    models: LADDER,
    fetch: fetchImpl,
    ...(onFallback && { onFallback }),
  });
}

async function collect(events: AsyncIterable<LLMEvent>): Promise<LLMEvent[]> {
  const out: LLMEvent[] = [];
  for await (const event of events) out.push(event);
  return out;
}

void describe('GeminiProvider model ladder', () => {
  void it('walks down the ladder on 429 then 503', async () => {
    const fake = fakeFetch({ 'model-a': 429, 'model-b': 503 });
    const fallbacks: string[] = [];
    const stream = await provider(fake.fetch, (m, s) => fallbacks.push(`${m}:${s}`)).stream(
      REQUEST,
    );
    assert.equal(stream.model, 'model-c');
    assert.deepEqual(
      fake.calls.map((c) => c.model),
      LADDER,
    );
    assert.deepEqual(fallbacks, ['model-a:429', 'model-b:503']);
    assert.deepEqual(await collect(stream.events), [{ type: 'text', delta: 'Salut' }]);
  });

  void it('stops at the first model that answers', async () => {
    const fake = fakeFetch({});
    const stream = await provider(fake.fetch).stream(REQUEST);
    assert.equal(stream.model, 'model-a');
    assert.equal(fake.calls.length, 1);
  });

  void it('sends the key in the x-goog-api-key header only', async () => {
    const fake = fakeFetch({});
    await provider(fake.fetch).stream(REQUEST);
    assert.equal(fake.calls[0]?.apiKey, 'test-key');
  });

  void it('fails with a retryable "unavailable" error when every model is saturated', async () => {
    const fake = fakeFetch({ 'model-a': 429, 'model-b': 503, 'model-c': 429 });
    await assert.rejects(provider(fake.fetch).stream(REQUEST), (err: unknown) => {
      assert.ok(err instanceof LLMError);
      assert.equal(err.code, 'unavailable');
      assert.equal(err.retryable, true);
      assert.equal(err.status, 429);
      return true;
    });
    assert.equal(fake.calls.length, 3);
  });

  void it('does not fall back on other client errors', async () => {
    const fake = fakeFetch({ 'model-a': 400 });
    await assert.rejects(provider(fake.fetch).stream(REQUEST), (err: unknown) => {
      assert.ok(err instanceof LLMError);
      assert.equal(err.code, 'unavailable');
      assert.equal(err.retryable, false);
      return true;
    });
    assert.equal(fake.calls.length, 1);
  });

  void it('reports a rejected key as not_configured', async () => {
    const fake = fakeFetch({ 'model-a': 403 });
    await assert.rejects(provider(fake.fetch).stream(REQUEST), { code: 'not_configured' });
  });

  void it('falls back on network failures', async () => {
    const fake = fakeFetch({ 'model-a': 'network' });
    const stream = await provider(fake.fetch).stream(REQUEST);
    assert.equal(stream.model, 'model-b');
  });

  void it('skips a model that answered 404 on later requests', async () => {
    const fake = fakeFetch({ 'model-a': 404 });
    const gemini = provider(fake.fetch);
    await gemini.stream(REQUEST);
    await gemini.stream(REQUEST);
    assert.deepEqual(
      fake.calls.map((c) => c.model),
      ['model-a', 'model-b', 'model-b'],
    );
  });

  void it('tries a saturated model last while it cools down, then first again', async () => {
    let clock = 0;
    const fake = fakeFetch({ 'model-a': 503 });
    const gemini = new GeminiProvider({
      apiKey: 'k',
      models: LADDER,
      fetch: fake.fetch,
      cooldownMs: 60_000,
      now: () => clock,
    });
    await gemini.stream(REQUEST); // a: 503 → b
    clock = 30_000;
    await gemini.stream(REQUEST); // a cooling → b directly
    clock = 61_000;
    await gemini.stream(REQUEST); // a ready again → 503 → b
    assert.deepEqual(
      fake.calls.map((c) => c.model),
      ['model-a', 'model-b', 'model-b', 'model-a', 'model-b'],
    );
  });

  void it('gives up on a model whose headers never come', async () => {
    const hanging = ((_input: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('aborted', 'AbortError'));
        });
      })) as typeof fetch;
    const gemini = new GeminiProvider({
      apiKey: 'k',
      models: ['model-a'],
      fetch: hanging,
      headersTimeoutMs: 20,
    });
    await assert.rejects(gemini.stream(REQUEST), { code: 'unavailable', retryable: true });
  });

  void it('never calls the API without a key', async () => {
    const fake = fakeFetch({});
    const gemini = new GeminiProvider({ apiKey: null, models: LADDER, fetch: fake.fetch });
    assert.equal(gemini.isConfigured(), false);
    await assert.rejects(gemini.stream(REQUEST), { code: 'not_configured', retryable: false });
    assert.equal(fake.calls.length, 0);
  });

  void it('rejects model names that could alter the URL', () => {
    assert.throws(() => new GeminiProvider({ apiKey: 'k', models: ['../evil?x='] }));
  });
});

void describe('GeminiProvider stream parsing', () => {
  void it('yields text deltas and tool calls with their signature, skipping thoughts', async () => {
    const fake = fakeFetch({
      'model-a': [
        { candidates: [{ content: { parts: [{ text: 'pensée', thought: true }] } }] },
        {
          candidates: [
            {
              content: {
                parts: [
                  {
                    functionCall: { id: 'c1', name: 'search_occupations', args: { limit: 5 } },
                    thoughtSignature: 'sig',
                  },
                ],
              },
            },
          ],
        },
        { candidates: [{ content: { parts: [{ text: 'Voici' }] } }] },
        { candidates: [{ content: { parts: [{ text: ' la suite' }] }, finishReason: 'STOP' }] },
      ],
    });
    const stream = await provider(fake.fetch).stream(REQUEST);
    assert.deepEqual(await collect(stream.events), [
      {
        type: 'tool_call',
        call: { name: 'search_occupations', args: { limit: 5 }, id: 'c1', signature: 'sig' },
      },
      { type: 'text', delta: 'Voici' },
      { type: 'text', delta: ' la suite' },
    ]);
  });

  void it('turns a blocked prompt into an LLMError', async () => {
    const fake = fakeFetch({ 'model-a': [{ promptFeedback: { blockReason: 'SAFETY' } }] });
    const stream = await provider(fake.fetch).stream(REQUEST);
    await assert.rejects(collect(stream.events), { code: 'invalid_response' });
  });
});
