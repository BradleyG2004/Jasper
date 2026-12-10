import { Sparkles } from 'pixelarticons/react';
import { useState } from 'react';
import type { EnvSuggestion } from '@eenv/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip } from '@/components/ui/tooltip';

interface EnvSuggestionBadgeProps {
  suggestion: EnvSuggestion;
  /** Picks an environment explicitly (an alternative, or the suggestion itself). */
  onPick: (envCode: string) => void;
}

/** "✨ Suggéré : FORM", with the alternatives one click away. */
export function EnvSuggestionBadge({ suggestion, onPick }: EnvSuggestionBadgeProps) {
  const [open, setOpen] = useState(false);
  if (suggestion.suggested === null) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Tooltip
        label={
          suggestion.free
            ? 'Environnement libre le moins chargé sur les 30 jours suivants'
            : 'Aucun environnement libre : c’est le moins occupé sur la période'
        }
      >
        <Badge variant={suggestion.free ? 'brand' : 'pending'} tabIndex={0}>
          <Sparkles className="size-3" aria-hidden />
          Suggéré : {suggestion.suggested}
          {!suggestion.free && ' (occupé)'}
        </Badge>
      </Tooltip>
      {suggestion.alternatives.length > 0 && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="sm">
              Autres suggestions
            </Button>
          </PopoverTrigger>
          <PopoverContent className="flex w-48 flex-col gap-1 p-1.5">
            {suggestion.alternatives.map((code) => (
              <Button
                key={code}
                type="button"
                variant="ghost"
                size="sm"
                className="justify-start"
                onClick={() => {
                  onPick(code);
                  setOpen(false);
                }}
              >
                {code}
              </Button>
            ))}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
