import type { ComponentType, SVGProps } from 'react';
import {
  ArrowUpBox,
  Circle,
  Clock,
  Hourglass,
  Key,
  Refresh,
  Tools,
  Zap,
} from 'pixelarticons/react';
import type * as React from 'react';

/** One icon per occupation type; unknown types fall back to a plain circle. */
const TYPE_ICONS: Partial<Record<string, ComponentType<SVGProps<SVGSVGElement>>>> = {
  preparation: Key,
  derogation: Hourglass,
  intervention: Zap,
  vacation: Clock,
  utilisation: Circle,
  refresh: Refresh,
  version_upgrade: ArrowUpBox,
  update: Tools,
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
