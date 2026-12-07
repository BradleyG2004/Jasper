import type { JasperEvent } from '@eenv/shared';

const EVENT_BOUNDARY = /\r?\n\r?\n/;

function dataOf(block: string): string {
  return block
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n');
}

function isJasperEvent(value: unknown): value is JasperEvent {
  return typeof value === 'object' && value !== null && 'type' in value;
}

/**
 * Parses the SSE body of POST /api/jasper/chat. EventSource cannot POST, so the
 * stream is read by hand from fetch.
 */
export async function* readJasperEvents(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let match = EVENT_BOUNDARY.exec(buffer);
    while (match) {
      const data = dataOf(buffer.slice(0, match.index));
      buffer = buffer.slice(match.index + match[0].length);
      if (data !== '') {
        const event: unknown = JSON.parse(data);
        if (isJasperEvent(event)) yield event;
      }
      match = EVENT_BOUNDARY.exec(buffer);
    }
  }
}
