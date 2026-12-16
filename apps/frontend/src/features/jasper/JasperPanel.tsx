import { AnimatePresence, motion } from 'framer-motion';
import { Close, Sparkles } from 'pixelarticons/react';
import { useEffect, useRef } from 'react';
import type * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { spring } from '@/lib/motion';
import { modelLabel } from './format';
import { JasperComposer } from './JasperComposer';
import { JasperMessage } from './JasperMessage';
import { useJasper, type AssistantBlock } from './jasperStore';

const SUGGESTIONS = [
  'Qu’est-ce qui se passe sur FORM cette semaine ?',
  'Liste les préparations à venir sur PERF',
  'Quels envs sont libres entre lundi et vendredi ?',
  'Fais une demande pour FORM du 15 au 20 pour le projet X',
];

function Suggestions({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div className="flex flex-1 flex-col justify-end gap-3 pb-2">
      <p className="text-[13px] text-label-2">
        Bonjour, je lis le planning des environnements pour toi. Je ne modifie rien : je prépare des
        brouillons que tu valides.
      </p>
      <div className="flex flex-col items-start gap-2">
        {SUGGESTIONS.map((text) => (
          <button
            key={text}
            type="button"
            onClick={() => {
              onPick(text);
            }}
            className="rounded-full bg-fill px-3 py-1.5 text-left text-[13px] font-medium text-label outline-none transition-colors hover:bg-fill-strong focus-visible:ring-4 focus-visible:ring-ring active:scale-[0.98]"
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

interface JasperPanelProps {
  renderDraft?: (block: Extract<AssistantBlock, { kind: 'draft' }>) => React.ReactNode;
}

/** Floating panel, bottom-right, at most half the viewport high (420 px wide, full width less margins on mobile). Not modal. */
export function JasperPanel({ renderDraft = () => null }: JasperPanelProps) {
  const { state, messages, close, send } = useJasper();
  const scrollRef = useRef<HTMLDivElement>(null);

  // Keep the newest content in view while streaming.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  return (
    <AnimatePresence>
      {state.isOpen && (
        <motion.aside
          aria-label="Jasper, assistant"
          className="fixed right-6 bottom-6 z-40 flex max-h-[50vh] min-h-[320px] w-[calc(100%-3rem)] flex-col overflow-hidden rounded-card border border-separator bg-surface shadow-float sm:w-[420px]"
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 20, opacity: 0 }}
          transition={spring}
          onKeyDown={(event) => {
            if (event.key === 'Escape') close();
          }}
        >
          <header className="flex h-14 shrink-0 items-center gap-2 border-b border-separator px-4">
            <Sparkles className="size-4 text-brand" aria-hidden />
            <h2 className="text-[15px] font-semibold text-label">Jasper</h2>
            <Badge title="Modèle ayant produit la dernière réponse">
              {modelLabel(state.model)}
            </Badge>
            <span className="flex-1" />
            <Button variant="ghost" size="icon" onClick={close} aria-label="Fermer Jasper">
              <Close />
            </Button>
          </header>

          <div
            ref={scrollRef}
            className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4"
            aria-live="polite"
          >
            {messages.length === 0 ? (
              <Suggestions onPick={(text) => void send(text)} />
            ) : (
              messages.map((message) => (
                <JasperMessage key={message.id} message={message} renderDraft={renderDraft} />
              ))
            )}
          </div>

          <JasperComposer
            disabled={state.isStreaming}
            autoFocus={state.isOpen}
            onSend={(text) => void send(text)}
          />
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
