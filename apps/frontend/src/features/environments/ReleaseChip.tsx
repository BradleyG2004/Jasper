import type { EnvRelease } from '@eenv/shared';
import { formatDay } from '@/lib/format';
import { cn } from '@/lib/utils';

/** `P@ 4.46` pill; a planned release reads `→ 4.47`. */
export function ReleaseChip({
  release,
  planned = false,
  className,
}: {
  release: EnvRelease | null;
  planned?: boolean;
  className?: string;
}) {
  if (!release) return null;
  const date = formatDay(release.installedOn);
  return (
    <span
      title={
        planned
          ? `${release.releaseLabel} prévue le ${date}`
          : `${release.releaseLabel} installée le ${date}`
      }
      className={cn(
        'inline-flex w-fit items-center gap-1 rounded-chip px-1.5 py-px text-[10.5px] font-semibold tabular-nums whitespace-nowrap',
        planned ? 'bg-pending/12 text-pending' : 'bg-approved/12 text-approved',
        className,
      )}
    >
      {planned ? '→' : 'P@'} {release.releaseLabel}
    </span>
  );
}
