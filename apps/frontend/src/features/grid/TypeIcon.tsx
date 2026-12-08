import {
  Circle,
  CircleArrowUp,
  Clock,
  Hourglass,
  KeyRound,
  RefreshCw,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type * as React from 'react';

/** One icon per occupation type; unknown types fall back to a plain circle. */
const TYPE_ICONS: Partial<Record<string, LucideIcon>> = {
  preparation: KeyRound,
  derogation: Hourglass,
  intervention: Zap,
  vacation: Clock,
  utilisation: Circle,
  refresh: RefreshCw,
  version_upgrade: CircleArrowUp,
  update: Wrench,
};

interface TypeIconProps {
  code: string;
  className?: string;
  style?: React.CSSProperties;
}

/** Occupation type icon (the "utilisation" circle is drawn filled). */
export function TypeIcon({ code, className, style }: TypeIconProps) {
  const Icon = TYPE_ICONS[code] ?? Circle;
  return (
    <Icon
      aria-hidden
      {...(className !== undefined && { className })}
      {...(style !== undefined && { style })}
      {...(code === 'utilisation' && { fill: 'currentColor' })}
    />
  );
}
