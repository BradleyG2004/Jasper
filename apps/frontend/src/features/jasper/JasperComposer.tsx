import { ArrowUp } from 'pixelarticons/react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { MAX_MESSAGE_LENGTH } from './jasperStore';

const MAX_HEIGHT_PX = 160;

interface JasperComposerProps {
  disabled: boolean;
  autoFocus: boolean;
  onSend: (text: string) => void;
}

/** Auto-resizing textarea: Enter sends, Shift+Enter adds a line. */
export function JasperComposer({ disabled, autoFocus, onSend }: JasperComposerProps) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const textarea = ref.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, MAX_HEIGHT_PX)}px`;
  }, [text]);

  useEffect(() => {
    if (autoFocus && !disabled) ref.current?.focus();
  }, [autoFocus, disabled]);

  const submit = () => {
    if (disabled || text.trim() === '') return;
    onSend(text);
    setText('');
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const nearLimit = text.length > MAX_MESSAGE_LENGTH * 0.9;
  return (
    <form
      className="shrink-0 border-t border-separator p-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="flex items-end gap-2 rounded-card bg-fill px-3 py-2 focus-within:ring-4 focus-within:ring-ring">
        <textarea
          ref={ref}
          rows={1}
          value={text}
          maxLength={MAX_MESSAGE_LENGTH}
          disabled={disabled}
          onChange={(event) => {
            setText(event.target.value);
          }}
          onKeyDown={handleKeyDown}
          placeholder={disabled ? 'Jasper répond…' : 'Pose une question sur le planning…'}
          aria-label="Message pour Jasper"
          className="max-h-40 min-h-6 flex-1 resize-none bg-transparent text-[14px] leading-6 text-label outline-none placeholder:text-label-3 disabled:opacity-60"
        />
        <Button
          type="submit"
          size="icon"
          disabled={disabled || text.trim() === ''}
          aria-label="Envoyer"
          className="size-7 rounded-full"
        >
          <ArrowUp />
        </Button>
      </div>
      <p
        className={cn(
          'mt-1 text-right text-[11px] tabular-nums',
          nearLimit ? 'text-brand-text' : 'text-label-3',
        )}
        aria-live="polite"
      >
        {text.length}/{MAX_MESSAGE_LENGTH}
      </p>
    </form>
  );
}
