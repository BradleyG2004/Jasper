import type { Environment } from '@eenv/shared';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';

interface EnvFilterProps {
  environments: readonly Environment[];
  selected: readonly string[];
  onChange: (codes: string[]) => void;
}

// Families mirror the sections of the legacy Excel planning.
// TODO(iter2): store the family on eenv_environments instead of deriving it from the code.
const FAMILIES = ['Recette', 'Projets', 'Migrations', 'Production'] as const;
type Family = (typeof FAMILIES)[number];

function familyOf(code: string): Family {
  if (/^PROJ\d+$/.test(code) || code === 'FORM') return 'Projets';
  if (/^MIG\d+$/.test(code)) return 'Migrations';
  if (code === 'PROD') return 'Production';
  return 'Recette';
}

/** Multi-select environment filter as chips grouped by family. Nothing selected = all. */
export function EnvFilter({ environments, selected, onChange }: EnvFilterProps) {
  const toggle = (code: string, pressed: boolean) => {
    onChange(pressed ? [...selected, code] : selected.filter((c) => c !== code));
  };
  const groups = FAMILIES.map((family) => ({
    family,
    items: environments.filter((env) => familyOf(env.code) === family),
  })).filter((group) => group.items.length > 0);

  return (
    <div
      role="group"
      aria-label="Filtrer par environnement"
      className="flex flex-wrap items-center gap-x-5 gap-y-2"
    >
      {groups.map(({ family, items }) => (
        <div key={family} role="group" aria-label={family} className="flex items-center gap-1">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-label-3">
            {family}
          </span>
          {items.map((env) => (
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
        </div>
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
