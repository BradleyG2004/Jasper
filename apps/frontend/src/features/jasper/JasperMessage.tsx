import { Search } from 'pixelarticons/react';
import type * as React from 'react';
import { cn } from '@/lib/utils';
import { resultLabel, toolLabel } from './format';
import type { AssistantBlock, JasperMessage as Message } from './jasperStore';

const LINK = /(https?:\/\/[^\s<>"']+)/g;

/** Plain text with clickable URLs (no Markdown rendering by design). */
function Linkified({ text }: { text: string }) {
  return (
    <>
      {text.split(LINK).map((part, i) =>
        i % 2 === 1 ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noreferrer noopener"
            className="underline underline-offset-2"
          >
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}

function ToolLine({ block }: { block: Extract<AssistantBlock, { kind: 'tool' }> }) {
  const result = resultLabel(block.step);
  return (
    <p className="flex items-center gap-1.5 text-xs text-label-3">
      <Search className="size-3 shrink-0" aria-hidden />
      <span>
        {toolLabel(block.step)}
        {result !== null && ` · ${result}`}
      </span>
    </p>
  );
}

function Thinking() {
  return (
    <p className="flex items-center gap-1.5 text-[13px] text-label-2" role="status">
      Jasper réfléchit
      <span className="flex gap-0.5" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="size-1 animate-bounce rounded-full bg-label-3"
            style={{ animationDelay: `${i * 120}ms` }}
          />
        ))}
      </span>
    </p>
  );
}

function Bubble({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        'max-w-[88%] rounded-2xl px-3.5 py-2 text-[14px] leading-relaxed whitespace-pre-wrap',
        className,
      )}
    >
      {children}
    </div>
  );
}

interface JasperMessageProps {
  message: Message;
  renderDraft: (block: Extract<AssistantBlock, { kind: 'draft' }>) => React.ReactNode;
}

export function JasperMessage({ message, renderDraft }: JasperMessageProps) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <Bubble className="rounded-br-md bg-selected text-selected-fg">{message.text}</Bubble>
      </div>
    );
  }

  const hasText = message.blocks.some((b) => b.kind === 'text');
  return (
    <div className="flex flex-col items-start gap-1.5">
      {message.blocks.map((block, i) => {
        switch (block.kind) {
          case 'tool':
            return <ToolLine key={i} block={block} />;
          case 'text':
            return (
              <Bubble key={i} className="rounded-bl-md bg-fill text-label">
                <Linkified text={block.text} />
              </Bubble>
            );
          case 'draft':
            return <div key={block.actionId}>{renderDraft(block)}</div>;
        }
      })}
      {message.status === 'streaming' && !hasText && <Thinking />}
      {message.status === 'error' && !hasText && (
        <p className="text-xs text-humanis">Pas de réponse : voir la notification.</p>
      )}
    </div>
  );
}
