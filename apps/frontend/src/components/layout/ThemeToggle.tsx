import { SegmentedControl, type SegmentOption } from '@/components/ui/segmented-control';
import { useTheme, type ThemePreference } from '@/hooks/useTheme';

const OPTIONS: readonly SegmentOption<ThemePreference>[] = [
  { value: 'system', label: 'Auto' },
  { value: 'light', label: 'Clair' },
  { value: 'dark', label: 'Sombre' },
];

export function ThemeToggle() {
  const [preference, setPreference] = useTheme();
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
