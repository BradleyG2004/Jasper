import { Monitor, Moon, Sun } from 'pixelarticons/react';
import { Button } from '@/components/ui/button';
import { SegmentedControl, type SegmentOption } from '@/components/ui/segmented-control';
import { Tooltip } from '@/components/ui/tooltip';
import { useTheme, type ThemePreference } from '@/hooks/useTheme';

const OPTIONS: readonly SegmentOption<ThemePreference>[] = [
  { value: 'system', label: 'Auto' },
  { value: 'light', label: 'Clair' },
  { value: 'dark', label: 'Sombre' },
];

const NEXT: Record<ThemePreference, ThemePreference> = {
  system: 'light',
  light: 'dark',
  dark: 'system',
};
const ICONS = { system: Monitor, light: Sun, dark: Moon };

/** Segmented control; `compact` (collapsed sidebar): one button cycling the three choices. */
export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [preference, setPreference] = useTheme();
  if (compact) {
    const Icon = ICONS[preference];
    const label = `Apparence : ${OPTIONS.find((o) => o.value === preference)?.label ?? ''}`;
    return (
      <Tooltip label={label} side="right">
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          onClick={() => {
            setPreference(NEXT[preference]);
          }}
        >
          <Icon aria-hidden />
        </Button>
      </Tooltip>
    );
  }
  return (
    <SegmentedControl
      aria-label="Apparence"
      value={preference}
      onValueChange={setPreference}
      options={OPTIONS}
      className="w-full [&>button]:min-w-0 [&>button]:flex-1"
    />
  );
}
