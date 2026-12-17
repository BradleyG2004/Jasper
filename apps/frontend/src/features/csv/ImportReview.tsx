import { useMutation, useQueryClient } from '@tanstack/react-query';
import { WarningDiamond } from 'pixelarticons/react';
import { useState } from 'react';
import type { ImportAnalysis, ImportDecisions, ImportItem } from '@eenv/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { FormAlert } from '@/features/auth/FormAlert';
import { api, type ImportKind } from '@/lib/api';
import { pendingCount, plannedCounts } from './importDecisions';

/**
 * Review of an import before anything is written: the API analyses the file, the user settles
 * every conflict (date mismatch, duplicate, overlap…) and may leave new lines out, then
 * validates. Every import screen uses it under its own file picker.
 */
export function ImportReview({ kind, file }: { kind: ImportKind; file: File | null }) {
  const queryClient = useQueryClient();
  const [decisions, setDecisions] = useState<ImportDecisions>({});
  const analyse = useMutation({
    mutationFn: (selected: File) => api.analyseImport(kind, selected),
    onMutate: () => {
      setDecisions({});
      apply.reset();
    },
  });
  const apply = useMutation({
    mutationFn: ({ selected, chosen }: { selected: File; chosen: ImportDecisions }) =>
      api.applyImport(kind, selected, chosen),
    onSuccess: async (outcome) => {
      await queryClient.invalidateQueries(); // occupations, releases, requests, dashboard
      toast(
        `Import validé : ${String(outcome.added)} ajout(s), ${String(outcome.updated)} modification(s)`,
      );
    },
  });
  const analysis = analyse.data;
  const decide = (key: string, value: string) => {
    setDecisions((current) => ({ ...current, [key]: value }));
  };

  return (
    <div className="flex flex-col gap-3 text-[13px]">
      <div className="flex justify-end">
        <Button
          variant={analysis ? 'secondary' : 'primary'}
          disabled={!file || analyse.isPending}
          onClick={() => {
            if (file) analyse.mutate(file);
          }}
        >
          {analyse.isPending ? 'Analyse…' : analysis ? 'Relancer l’analyse' : 'Analyser le fichier'}
        </Button>
      </div>
      {analyse.isError && <FormAlert>{analyse.error.message}</FormAlert>}
      {analysis && !apply.isSuccess && (
        <Review analysis={analysis} decisions={decisions} decide={decide} setAll={setDecisions} />
      )}
      {apply.isError && <FormAlert>{apply.error.message}</FormAlert>}
      {apply.data ? (
        <FormAlert tone="info">
          Import validé : {apply.data.added} ajout(s), {apply.data.updated} modification(s),{' '}
          {apply.data.skipped} ligne(s) laissée(s) de côté.
        </FormAlert>
      ) : (
        analysis && (
          <ApplyBar
            analysis={analysis}
            decisions={decisions}
            busy={apply.isPending}
            onApply={() => {
              if (file) apply.mutate({ selected: file, chosen: decisions });
            }}
          />
        )
      )}
    </div>
  );
}

function Review({
  analysis,
  decisions,
  decide,
  setAll,
}: {
  analysis: ImportAnalysis;
  decisions: ImportDecisions;
  decide: (key: string, value: string) => void;
  setAll: (next: ImportDecisions) => void;
}) {
  const by = (status: ImportItem['status']) => analysis.items.filter((i) => i.status === status);
  const conflicts = by('conflict');
  const fresh = by('new');
  const same = by('same');
  // Bulk choices: each conflict's first option is the file's version (skip is never first
  // but for a duplicate line, where ignoring it is the file-faithful choice).
  const everywhere = (pick: (item: ImportItem) => string | undefined) => {
    const next = { ...decisions };
    for (const item of conflicts) {
      const value = pick(item);
      if (value !== undefined) next[item.key] = value;
    }
    setAll(next);
  };

  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="flex flex-wrap gap-2">
        <Badge variant="brand">{fresh.length} nouvelle(s)</Badge>
        <Badge>{same.length} déjà présente(s)</Badge>
        <Badge variant={conflicts.length > 0 ? 'pending' : 'neutral'}>
          {conflicts.length} à arbitrer
        </Badge>
        <Badge variant={analysis.failedRows.length > 0 ? 'danger' : 'neutral'}>
          {analysis.failedRows.length} illisible(s)
        </Badge>
      </p>

      {conflicts.length > 0 && (
        <section aria-labelledby="import-conflicts" className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="import-conflicts" className="flex-1 font-semibold text-label">
              Incohérences à arbitrer
            </h3>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                everywhere((item) => item.choices[0]?.value);
              }}
            >
              Premier choix partout
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                everywhere((item) => item.choices.find((c) => c.value === 'skip')?.value);
              }}
            >
              Tout ignorer
            </Button>
          </div>
          <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto pr-1">
            {conflicts.map((item) => (
              <li key={item.key} className="rounded-control bg-fill px-3 py-2">
                <p className="font-medium text-label">
                  <span className="text-label-2 tabular-nums">Ligne {item.rowNumber} · </span>
                  {item.label}
                </p>
                <ul className="my-1 flex flex-col gap-0.5">
                  {item.issues.map((issue) => (
                    <li key={issue} className="flex items-start gap-1.5 text-pending">
                      <WarningDiamond className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      {issue}
                    </li>
                  ))}
                </ul>
                <fieldset className="flex flex-wrap gap-x-4 gap-y-1">
                  <legend className="sr-only">Que faire de la ligne {item.rowNumber} ?</legend>
                  {item.choices.map((choice) => (
                    <label key={choice.value} className="flex items-center gap-1.5 text-label">
                      <input
                        type="radio"
                        name={`import-${item.key}`}
                        className="accent-(--brand)"
                        checked={decisions[item.key] === choice.value}
                        onChange={() => {
                          decide(item.key, choice.value);
                        }}
                      />
                      {choice.label}
                    </label>
                  ))}
                </fieldset>
              </li>
            ))}
          </ul>
        </section>
      )}

      {fresh.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium text-label">
            {fresh.length} ligne(s) nouvelle(s), importées sauf si tu les décoches
          </summary>
          <ul className="mt-1 flex max-h-56 flex-col gap-1 overflow-y-auto">
            {fresh.map((item) => (
              <li key={item.key}>
                <label className="flex items-start gap-2 text-label">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-(--brand)"
                    checked={decisions[item.key] !== 'skip'}
                    onChange={(event) => {
                      decide(item.key, event.target.checked ? 'add' : 'skip');
                    }}
                  />
                  <span>
                    <span className="text-label-2 tabular-nums">Ligne {item.rowNumber} · </span>
                    {item.label}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </details>
      )}

      {same.length > 0 && (
        <details>
          <summary className="cursor-pointer text-label-2">
            {same.length} ligne(s) déjà présente(s), ignorées
          </summary>
          <ul className="mt-1 flex max-h-40 flex-col gap-0.5 overflow-y-auto text-label-2">
            {same.map((item) => (
              <li key={item.key}>
                Ligne {item.rowNumber} · {item.label}
                {item.issues.length > 0 && ` (${item.issues.join(', ')})`}
              </li>
            ))}
          </ul>
        </details>
      )}

      {analysis.failedRows.length > 0 && (
        <details open>
          <summary className="cursor-pointer font-medium text-danger">
            {analysis.failedRows.length} ligne(s) illisible(s), jamais importées : corrige le
            fichier puis relance l’analyse
          </summary>
          <table className="mt-1 w-full text-left">
            <tbody className="divide-y divide-separator">
              {analysis.failedRows.map((row) => (
                <tr key={row.rowNumber}>
                  <td className="w-20 py-1 align-top tabular-nums">Ligne {row.rowNumber}</td>
                  <td className="py-1 text-danger">{row.errors.join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}

function ApplyBar({
  analysis,
  decisions,
  busy,
  onApply,
}: {
  analysis: ImportAnalysis;
  decisions: ImportDecisions;
  busy: boolean;
  onApply: () => void;
}) {
  const left = pendingCount(analysis, decisions);
  const { writes } = plannedCounts(analysis, decisions);
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {left > 0 && <span className="text-pending">Encore {left} incohérence(s) à arbitrer</span>}
      <Button disabled={left > 0 || writes === 0 || busy} onClick={onApply}>
        {busy ? 'Import…' : `Valider l’import (${String(writes)} ligne(s))`}
      </Button>
    </div>
  );
}
