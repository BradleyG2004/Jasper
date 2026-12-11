import { useQuery } from '@tanstack/react-query';
import type { ComponentType, ReactNode, SVGProps } from 'react';
import type { DashboardResponse, EnvOccupancy } from '@eenv/shared';
import { CalendarWeeks, Check, ClipboardNote, Play, WarningDiamond } from 'pixelarticons/react';
import { Link } from 'react-router';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SegmentedControl, type SegmentOption } from '@/components/ui/segmented-control';
import { useAuth } from '@/features/auth/useAuth';
import { useStoredFlag } from '@/hooks/useStoredFlag';
import { api } from '@/lib/api';
import { formatDay, formatPercent } from '@/lib/format';
import { cn } from '@/lib/utils';

type Window = '30' | '90';
const WINDOWS: readonly SegmentOption<Window>[] = [
  { value: '30', label: '30 jours' },
  { value: '90', label: '90 jours' },
];

const calendarLink = (envCode?: string) =>
  envCode === undefined ? '/?view=grid' : `/?view=grid&envs=${encodeURIComponent(envCode)}`;

function addDays(day: string, count: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
}

function Kpi({
  icon: Icon,
  label,
  value,
  caption,
  to,
  tone,
}: {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  label: string;
  value: number | string;
  caption: string;
  /** Absent: a plain card (the figure is detailed further down the page). */
  to?: string;
  tone: 'navy' | 'pending' | 'humanis' | 'approved';
}) {
  const toneClass = {
    navy: 'bg-fill text-label',
    pending: 'bg-pending/12 text-pending',
    humanis: 'bg-humanis/12 text-humanis',
    approved: 'bg-approved/12 text-approved',
  }[tone];
  const body = (
    <div className="flex items-start gap-3">
      <span className={cn('grid size-9 shrink-0 place-items-center rounded-control', toneClass)}>
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-[13px] text-label-2">{label}</p>
        <p className="font-display text-2xl leading-tight font-semibold text-label tabular-nums">
          {value}
        </p>
        <p className="text-xs text-label-2">{caption}</p>
      </div>
    </div>
  );
  const cardClass = 'rounded-card bg-surface p-4 shadow-soft ring-1 ring-separator';
  return to === undefined ? (
    <div className={cardClass}>{body}</div>
  ) : (
    <Link
      to={to}
      className={cn(
        cardClass,
        'transition-shadow hover:shadow-float focus-visible:ring-4 focus-visible:ring-ring focus-visible:outline-none',
      )}
    >
      {body}
    </Link>
  );
}

function Section({
  title,
  subtitle,
  aside,
  className,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={cn('flex flex-col gap-4', className)}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[15px] font-semibold text-label">{title}</h2>
          {subtitle !== undefined && <p className="mt-0.5 text-xs text-label-2">{subtitle}</p>}
        </div>
        {aside}
      </div>
      {children}
    </Card>
  );
}

/** Bar colour: over capacity in rose, busy (≥ 80 %) in amber, otherwise green. */
function barTone(row: EnvOccupancy): string {
  if (row.limit !== null && row.peak > row.limit) return 'bg-humanis';
  if (row.rate >= 0.8) return 'bg-pending';
  return 'bg-approved';
}

function OccupancyRow({ row }: { row: EnvOccupancy }) {
  const over = row.limit !== null && row.peak > row.limit;
  return (
    <li className="grid grid-cols-[minmax(0,9rem)_1fr_3.5rem_4.5rem] items-center gap-3 text-[13px]">
      <Link
        to={calendarLink(row.envCode)}
        className="flex min-w-0 items-center gap-1.5 font-medium text-label hover:text-brand-text"
        title={`Voir ${row.envCode} dans le calendrier`}
      >
        <span className="truncate">{row.envCode}</span>
        {row.currentRelease !== null && (
          <span className="text-[10.5px] font-semibold text-approved tabular-nums">
            {row.currentRelease}
          </span>
        )}
      </Link>
      <div
        className="h-2 overflow-hidden rounded-full bg-fill"
        role="meter"
        aria-label={`Taux d’occupation de ${row.envCode}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(row.rate * 100)}
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-500', barTone(row))}
          style={{ width: `${String(Math.max(row.rate * 100, row.rate > 0 ? 2 : 0))}%` }}
        />
      </div>
      <span className="text-right font-semibold text-label tabular-nums">
        {formatPercent(row.rate)}
      </span>
      <span
        className={cn('text-right text-xs tabular-nums', over ? 'text-humanis' : 'text-label-2')}
        title={
          row.limit === null
            ? 'Campagnes simultanées au plus fort (capacité non renseignée)'
            : 'Campagnes simultanées au plus fort / capacité'
        }
      >
        pic {row.peak}
        {row.limit !== null && `/${String(row.limit)}`}
      </span>
    </li>
  );
}

function AlertsList({ data }: { data: DashboardResponse }) {
  const noCapacity = data.occupancy.every((o) => o.limit === null);
  if (data.capacityAlerts.length === 0 && data.upcomingReleases.length === 0) {
    return (
      <div className="flex flex-col gap-2 text-[13px] text-label-2">
        <p>Aucune alerte sur les {data.horizonDays} prochains jours.</p>
        {noCapacity && (
          <p className="text-xs">
            Aucune capacité n’est renseignée : les dépassements ne peuvent pas être détectés.{' '}
            <Link to="/environments" className="font-medium text-brand-text hover:underline">
              Renseigner les capacités
            </Link>
          </p>
        )}
      </div>
    );
  }
  return (
    <ul className="flex flex-col divide-y divide-separator text-[13px]">
      {data.capacityAlerts.map((alert) => (
        <li key={`${alert.envCode}-${alert.from}`} className="flex items-start gap-2 py-2">
          <WarningDiamond className="mt-0.5 size-4 shrink-0 text-humanis" aria-hidden />
          <div className="min-w-0">
            <Link
              to={calendarLink(alert.envCode)}
              className="font-medium text-label hover:text-brand-text"
            >
              {alert.envCode} : {alert.peak} campagnes pour {alert.limit} autorisée
              {alert.limit > 1 ? 's' : ''}
            </Link>
            <p className="text-xs text-label-2">
              {alert.from === alert.to
                ? `le ${formatDay(alert.from)}`
                : `du ${formatDay(alert.from)} au ${formatDay(alert.to)}`}
            </p>
          </div>
        </li>
      ))}
      {data.upcomingReleases.map((release) => (
        <li key={release.id} className="flex items-start gap-2 py-2">
          <span className="mt-0.5 rounded-chip bg-pending/12 px-1 text-[10px] font-bold text-pending">
            P@
          </span>
          <div className="min-w-0">
            <p className="font-medium text-label">
              {release.envCode} passe en {release.releaseLabel}
            </p>
            <p className="text-xs text-label-2">le {formatDay(release.installedOn)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function CategorySplit({ data }: { data: DashboardResponse }) {
  const total = data.byCategory.utilisation + data.byCategory.intervention;
  const rows = [
    { label: 'Utilisations', value: data.byCategory.utilisation, color: '#2964AE' },
    { label: 'Interventions', value: data.byCategory.intervention, color: '#636363' },
  ];
  return (
    <ul className="flex flex-col gap-3 text-[13px]">
      {rows.map((row) => (
        <li key={row.label} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-3">
          <span className="text-label">{row.label}</span>
          <div className="h-2 overflow-hidden rounded-full bg-fill">
            <div
              className="h-full rounded-full"
              style={{
                width: `${String(total === 0 ? 0 : (row.value / total) * 100)}%`,
                background: row.color,
              }}
            />
          </div>
          <span className="text-right font-semibold text-label tabular-nums">{row.value}</span>
        </li>
      ))}
    </ul>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const [longWindow, setLongWindow] = useStoredFlag('dashboard_90_days', false);
  const days = longWindow ? 90 : 30;
  const dashboard = useQuery({
    queryKey: ['dashboard', days],
    queryFn: () => api.dashboard(days),
  });
  const data = dashboard.data;
  const isValideur = user?.role === 'valideur';
  const alertCount = data ? data.capacityAlerts.length + data.upcomingReleases.length : 0;

  return (
    <AppLayout
      title="Tableau de bord"
      actions={
        <Button asChild variant="secondary" size="sm">
          <Link to="/?view=grid">
            <CalendarWeeks aria-hidden /> Calendrier
          </Link>
        </Button>
      }
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        {dashboard.isError && (
          <p
            role="alert"
            className="rounded-control bg-humanis/10 px-3 py-2 text-[13px] text-label"
          >
            Impossible de charger le tableau de bord : {dashboard.error.message}
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi
            icon={Play}
            label="Utilisations en cours"
            value={data?.activeToday ?? '–'}
            caption="aujourd’hui, tous environnements"
            to="/?view=grid"
            tone="navy"
          />
          <Kpi
            icon={ClipboardNote}
            label={isValideur ? 'Demandes à traiter' : 'Mes demandes en attente'}
            value={data?.pendingReservations ?? '–'}
            caption="en attente de décision"
            to={isValideur ? '/reservations/inbox' : '/reservations/mine'}
            tone="pending"
          />
          <Kpi
            icon={WarningDiamond}
            label="Alertes à venir"
            value={data ? alertCount : '–'}
            caption={`capacité et montées P@ (${String(data?.horizonDays ?? 14)} j)`}
            tone="humanis"
          />
          <Kpi
            icon={Check}
            label="Environnements libres"
            value={data?.freeEnvironments.length ?? '–'}
            caption={`sur les ${String(data?.horizonDays ?? 14)} prochains jours`}
            tone="approved"
          />
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Section
            className="lg:col-span-2"
            title="Taux d’occupation"
            subtitle={
              data
                ? `Jours occupés sur les ${String(data.days)} prochains jours (du ${formatDay(data.today)} au ${formatDay(addDays(data.today, data.days - 1))}), en jours calendaires`
                : 'Chargement…'
            }
            aside={
              <div className="flex items-center gap-2">
                {data && (
                  <span className="rounded-full bg-approved/12 px-2.5 py-1 text-[13px] font-bold text-approved tabular-nums">
                    {formatPercent(data.overallRate)}
                  </span>
                )}
                <SegmentedControl
                  aria-label="Fenêtre du taux d’occupation"
                  value={String(days) as Window}
                  options={WINDOWS}
                  onValueChange={(value) => {
                    setLongWindow(value === '90');
                  }}
                />
              </div>
            }
          >
            <ul className="flex flex-col gap-2.5">
              {data?.occupancy.map((row) => (
                <OccupancyRow key={row.envCode} row={row} />
              ))}
            </ul>
          </Section>

          <div className="flex flex-col gap-5">
            <Section
              title="Alertes"
              subtitle={`Dépassements de capacité et montées de version, ${String(data?.horizonDays ?? 14)} prochains jours`}
            >
              {data && <AlertsList data={data} />}
            </Section>
            <Section title="Répartition" subtitle="Campagnes présentes sur la période">
              {data && <CategorySplit data={data} />}
            </Section>
            <Section title="Libres" subtitle="Aucune campagne sur les 14 prochains jours">
              <div className="flex flex-wrap gap-1.5">
                {data?.freeEnvironments.length === 0 && (
                  <p className="text-[13px] text-label-2">Aucun environnement libre.</p>
                )}
                {data?.freeEnvironments.map((code) => (
                  <Link
                    key={code}
                    to={calendarLink(code)}
                    className="rounded-chip bg-approved/12 px-2 py-0.5 text-xs font-semibold text-approved hover:brightness-95"
                  >
                    {code}
                  </Link>
                ))}
              </div>
            </Section>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
