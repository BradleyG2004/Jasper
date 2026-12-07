import type { ToolStep } from './jasperStore';

/** Badge text: "Gemini · 3.6-flash", or just the provider before the first answer. */
export function modelLabel(model: string | null): string {
  return model === null ? 'Gemini' : `Gemini · ${model.replace(/^gemini-/, '')}`;
}

/** `2026-12-07` → `07/12`. */
export function shortDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[2] ?? ''}/${match[1] ?? ''}` : value;
}

function list(value: unknown): string | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  return value.map(String).join(', ');
}

function period(start: unknown, end: unknown): string {
  const from = shortDate(start);
  const to = shortDate(end);
  if (from !== null && to !== null) return from === to ? ` le ${from}` : ` du ${from} au ${to}`;
  if (from !== null) return ` à partir du ${from}`;
  if (to !== null) return ` jusqu’au ${to}`;
  return '';
}

const DRAFT_LABELS: Record<string, string> = {
  draft_update_occupation: 'Prépare une modification',
  draft_create_occupation: 'Prépare une création',
  draft_cancel_occupation: 'Prépare une annulation',
};

/** Discreet transcript line for a tool call, e.g. "Cherche sur FORM du 15/12 au 25/12". */
export function toolLabel({ tool, args }: ToolStep): string {
  switch (tool) {
    case 'search_occupations': {
      const envs = list(args.env_codes);
      const types = list(args.type_codes);
      return (
        'Cherche' +
        (envs !== null ? ` sur ${envs}` : ' sur tous les environnements') +
        (types !== null ? ` (${types})` : '') +
        period(args.start_date, args.end_date)
      );
    }
    case 'get_env_status':
      return `Vérifie l’état de ${String(args.env_code)}${period(args.at_date, args.at_date)}`;
    default:
      return DRAFT_LABELS[tool] ?? tool;
  }
}

export function resultLabel(step: ToolStep): string | null {
  if (step.count === undefined || step.tool.startsWith('draft_')) return null;
  return step.count <= 1 ? `${step.count} résultat` : `${step.count} résultats`;
}
