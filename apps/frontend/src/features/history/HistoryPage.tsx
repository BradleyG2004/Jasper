import { useInfiniteQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import type { AuditEntityType, AuditLogEntry } from '@eenv/shared';
import { AppLayout } from '@/components/layout/AppLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/field';
import { api } from '@/lib/api';

const ENTITY_LABELS: Record<AuditEntityType, string> = {
  occupation: 'Campagne',
  reservation_request: 'Demande',
  environment: 'Environnement',
  env_release: 'Version P@',
  env_deployment: 'Déploiement',
  env_vacation: 'Vacation',
  application: 'Application',
  application_version: 'Version d’application',
  user: 'Compte',
  role_promotion_request: 'Promotion',
};

const ACTION_LABELS: Record<
  string,
  { label: string; variant: 'neutral' | 'brand' | 'danger' | 'pending' | 'approved' }
> = {
  create: { label: 'Création', variant: 'approved' },
  update: { label: 'Modification', variant: 'brand' },
  delete: { label: 'Suppression', variant: 'danger' },
  user_signup: { label: 'Inscription', variant: 'neutral' },
  role_promoted: { label: 'Promu valideur', variant: 'approved' },
  role_promotion_rejected: { label: 'Promotion refusée', variant: 'danger' },
  reservation_created: { label: 'Demande déposée', variant: 'pending' },
  reservation_approved: { label: 'Demande approuvée', variant: 'approved' },
  reservation_rejected: { label: 'Demande rejetée', variant: 'danger' },
  reservation_cancelled: { label: 'Demande annulée', variant: 'neutral' },
};

const FIELD_LABELS: Record<string, string> = {
  title: 'Titre',
  startDate: 'Début',
  endDate: 'Fin',
  startAt: 'Début',
  endAt: 'Fin',
  envCode: 'Environnement',
  typeCode: 'Type',
  description: 'Description',
  status: 'Statut',
  label: 'Libellé',
  code: 'Code',
  capacityMode: 'Capacité',
  maxConcurrent: 'Max simultanées',
  isActive: 'Actif',
  releaseLabel: 'Version',
  installedOn: 'Installée le',
  reason: 'Motif',
  requesterUpn: 'Interlocuteur',
  projectName: 'Projet',
  teamName: 'Équipe',
  versionLabel: 'Version',
  releasedAt: 'Sortie',
  trigram: 'Trigramme',
  role: 'Rôle',
  overriddenConflicts: 'Conflits forcés',
};

const VALUE_LABELS: Record<string, string> = {
  true: 'oui',
  false: 'non',
  shared: 'partagé',
  exclusive: 'exclusif',
  active: 'active',
  cancelled: 'annulée',
};

const atFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function shown(value: string | null): string {
  if (value === null) return '∅';
  const text = VALUE_LABELS[value] ?? value;
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

function Changes({ entry }: { entry: AuditLogEntry }) {
  if (entry.changes.length === 0) return <span className="text-label-3">—</span>;
  const visible = entry.changes.slice(0, 4);
  return (
    <ul className="flex flex-col gap-0.5">
      {visible.map((change) => (
        <li key={change.field} className="text-xs text-label-2">
          <span className="font-medium text-label">
            {FIELD_LABELS[change.field] ?? change.field}
          </span>{' '}
          {entry.action === 'create' || change.before === null ? (
            shown(change.after)
          ) : (
            <>
              <span className="line-through decoration-label-3">{shown(change.before)}</span> →{' '}
              {shown(change.after)}
            </>
          )}
        </li>
      ))}
      {entry.changes.length > visible.length && (
        <li className="text-xs text-label-3">
          + {entry.changes.length - visible.length} autre(s) champ(s)
        </li>
      )}
    </ul>
  );
}

/** Valideurs: who requested, changed, approved or cancelled what, and when. */
export function HistoryPage() {
  const [entity, setEntity] = useState<AuditEntityType | ''>('');
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim());
  const history = useInfiniteQuery({
    queryKey: ['audit', entity, q],
    queryFn: ({ pageParam }) =>
      api.audit({
        ...(entity !== '' && { entity }),
        ...(q !== '' && { q }),
        ...(pageParam !== null && { before: pageParam }),
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
  const entries = history.data?.pages.flatMap((page) => page.entries) ?? [];

  return (
    <AppLayout title="Historique des actions">
      <div className="mx-auto flex max-w-6xl flex-col gap-4">
        <p className="text-[13px] text-label-2">
          Qui a demandé, modifié, validé ou annulé quoi, et quand. Chaque écriture de l’application
          est tracée.
        </p>
        <Card className="overflow-x-auto p-0">
          <div className="flex flex-wrap items-center gap-2 border-b border-separator p-3">
            <Input
              type="search"
              aria-label="Filtrer l’historique"
              placeholder="Personne, campagne, environnement…"
              className="h-8 max-w-xs"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
              }}
            />
            <Select
              aria-label="Type d’objet"
              className="h-8 w-auto"
              value={entity}
              onChange={(event) => {
                setEntity(event.target.value as AuditEntityType | '');
              }}
            >
              <option value="">Tous les objets</option>
              {Object.entries(ENTITY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <span className="ml-auto text-xs text-label-2 tabular-nums">
              {entries.length} action(s){history.hasNextPage ? ' affichée(s)' : ''}
            </span>
          </div>
          {history.isError && (
            <p role="alert" className="p-4 text-[13px] text-danger">
              Impossible de charger l’historique : {history.error.message}
            </p>
          )}
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-separator text-xs text-label-2">
              <tr>
                <th className="px-4 py-2.5 font-medium">Quand</th>
                <th className="px-4 py-2.5 font-medium">Qui</th>
                <th className="px-4 py-2.5 font-medium">Action</th>
                <th className="px-4 py-2.5 font-medium">Objet</th>
                <th className="px-4 py-2.5 font-medium">Détail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-separator align-top">
              {entries.map((entry) => {
                const action = ACTION_LABELS[entry.action] ?? {
                  label: entry.action,
                  variant: 'neutral' as const,
                };
                return (
                  <tr key={entry.id}>
                    <td className="px-4 py-2.5 whitespace-nowrap text-label-2 tabular-nums">
                      {atFormat.format(new Date(entry.at))}
                    </td>
                    <td className="max-w-[14rem] truncate px-4 py-2.5" title={entry.actor}>
                      {entry.actor}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={action.variant}>{action.label}</Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="text-xs text-label-2">{ENTITY_LABELS[entry.entityType]}</p>
                      <p className="font-medium text-label">
                        {entry.entityLabel ?? '(supprimé)'}
                        {entry.envCode !== null && entry.entityType !== 'environment' && (
                          <span className="ml-1.5 text-xs font-semibold text-brand-text">
                            {entry.envCode}
                          </span>
                        )}
                      </p>
                    </td>
                    <td className="px-4 py-2.5">
                      <Changes entry={entry} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!history.isPending && entries.length === 0 && (
            <p className="p-6 text-center text-[13px] text-label-2">
              Aucune action ne correspond à ces filtres.
            </p>
          )}
          {history.hasNextPage && (
            <div className="flex justify-center border-t border-separator p-3">
              <Button
                variant="secondary"
                size="sm"
                disabled={history.isFetchingNextPage}
                onClick={() => void history.fetchNextPage()}
              >
                Plus ancien
              </Button>
            </div>
          )}
        </Card>
      </div>
    </AppLayout>
  );
}
