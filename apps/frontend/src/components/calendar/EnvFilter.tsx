import type { Environment } from '@eenv/shared';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';

interface EnvFilterProps {
  environments: readonly Environment[];
  selected: readonly string[];
  onChange: (codes: string[]) => void;
}

/** Multi-select environment filter as toggleable chips. Nothing selected = all environments. */
export function EnvFilter({ environments, selected, onChange }: EnvFilterProps) {
  const toggle = (code: string, pressed: boolean) => {
    onChange(pressed ? [...selected, code] : selected.filter((c) => c !== code));
  };

  return (
    <div
      role="group"
      aria-label="Filtrer par environnement"
      className="flex flex-wrap items-center gap-1.5"
    >
      {environments.map((env) => (
        <Chip
          key={env.id}
          pressed={selected.includes(env.code)}
          onPressedChange={(pressed) => {
            toggle(env.code, pressed);
          }}
          title={env.label}
        >
          {env.code}
        </Chip>
      ))}
      {selected.length > 0 && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            onChange([]);
          }}
          className="text-brand-text"
        >
          Tout afficher
        </Button>
      )}
    </div>
  );
}
