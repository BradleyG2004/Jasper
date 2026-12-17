import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'pixelarticons/react';
import { useState } from 'react';
import type * as React from 'react';
import type { ImportResult } from '@eenv/shared';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { toast } from '@/components/ui/toast';
import { FormAlert } from '@/features/auth/FormAlert';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { CsvExportButton } from './CsvExportButton';
import { previewRows } from './csvPreview';

type Kind = 'occupations' | 'reservation-requests';

const KINDS = [
  { value: 'occupations', label: 'Campagnes' },
  { value: 'reservation-requests', label: 'Demandes' },
] as const;

const COLUMNS: Record<Kind, string> = {
  occupations:
    'environment_code ; type_code ; start_at ; end_at ; title ; author_email (+ description, requester_email, application_code, status)',
  'reservation-requests':
    'demandeur_email ; team_name ; test_type ; environment_code ; start_at ; end_at (+ project_name, needs_performance, mep_date, apps_versions_free_text, note, status = pending)',
};

export function ResultTable({ result, summary }: { result: ImportResult; summary?: string }) {
  return (
    <div className="mt-4 flex flex-col gap-2 text-[13px]">
      <p role="status" className="font-medium text-label">
        {summary ??
          `${String(result.successCount)} ligne(s) importée(s), ${String(result.failedRows.length)} en erreur.`}
      </p>
      {result.failedRows.length > 0 && (
        <table className="w-full text-left">
          <thead className="text-label-2">
            <tr>
              <th className="w-20 py-1 font-medium">Ligne</th>
              <th className="py-1 font-medium">Erreurs</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-separator">
            {result.failedRows.map((row) => (
              <tr key={row.rowNumber}>
                <td className="py-1.5 align-top tabular-nums">{row.rowNumber}</td>
                <td className="py-1.5 text-danger">{row.errors.join(' · ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** Valideurs import CSV files (Excel « CSV UTF-8 ») and export the data. */
export function CsvImportPage() {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<Kind>('occupations');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string[][]>([]);
  const [strict, setStrict] = useState(true);
  const [dragging, setDragging] = useState(false);

  const upload = useMutation({
    mutationFn: (selected: File) => api.importCsv(kind, selected, strict),
    onSuccess: async (result) => {
      if (result.successCount > 0) {
        await queryClient.invalidateQueries(); // occupations and requests both change
        toast(`${result.successCount} ligne(s) importée(s)`);
      }
    },
  });

  function choose(selected: File | undefined) {
    if (!selected) return;
    setFile(selected);
    upload.reset();
    void selected.text().then((text) => {
      setPreview(previewRows(text));
    });
  }

  function drop(event: React.DragEvent) {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  }

  const [header, ...rows] = preview;
  return (
    <AppLayout title="Import / export CSV">
      <div className="flex max-w-4xl flex-col gap-5">
        <Card>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-[15px] font-semibold text-label">Importer</h2>
            <SegmentedControl
              aria-label="Type de données"
              value={kind}
              onValueChange={(next) => {
                setKind(next);
                upload.reset();
              }}
              options={KINDS}
            />
          </div>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <p className="flex-1 text-xs text-label-2">Colonnes : {COLUMNS[kind]}</p>
            <CsvExportButton path={`/api/csv/templates/${kind}`} label="Modèle Excel" />
          </div>
          <p className="mb-3 text-xs text-label-2">
            Le modèle propose les listes du catalogue (environnements, types, équipes…) et contrôle
            les dates. Une fois rempli : « Enregistrer sous » → « CSV UTF-8 (délimité par des
            points-virgules) », puis dépose le fichier ici.
          </p>

          <label
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => {
              setDragging(false);
            }}
            onDrop={drop}
            className={cn(
              'flex cursor-pointer flex-col items-center gap-2 rounded-card border-2 border-dashed border-separator p-6 text-center text-[13px] text-label-2 transition-colors focus-within:ring-4 focus-within:ring-ring',
              dragging && 'border-brand bg-brand-soft',
            )}
          >
            <Upload className="size-6" aria-hidden />
            <span>
              {file ? file.name : 'Dépose un fichier .csv ici, ou clique pour le choisir'}
            </span>
            <span className="text-xs">UTF-8, séparateur « ; » (Excel : « CSV UTF-8 »)</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(event) => {
                choose(event.target.files?.[0]);
              }}
            />
          </label>

          {header && (
            <div className="mt-4 overflow-x-auto">
              <p className="mb-1 text-xs text-label-2">Aperçu (5 premières lignes)</p>
              <table className="w-full text-left text-xs">
                <thead className="text-label-2">
                  <tr>
                    {header.map((cell, i) => (
                      <th key={i} className="whitespace-nowrap px-2 py-1 font-medium">
                        {cell}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-separator text-label">
                  {rows.map((row, r) => (
                    <tr key={r}>
                      {row.map((cell, i) => (
                        <td key={i} className="max-w-48 truncate whitespace-nowrap px-2 py-1">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-[13px] text-label">
              <input
                type="checkbox"
                checked={strict}
                onChange={(event) => {
                  setStrict(event.target.checked);
                }}
              />
              Tout ou rien (rien n’est importé si une ligne est en erreur)
            </label>
            <Button
              disabled={!file || upload.isPending}
              onClick={() => {
                if (file) upload.mutate(file);
              }}
            >
              {upload.isPending ? 'Import…' : 'Importer'}
            </Button>
          </div>
          {upload.isError && <FormAlert>{upload.error.message}</FormAlert>}
          {upload.data && <ResultTable result={upload.data} />}
        </Card>

        <Card>
          <h2 className="mb-1 text-[15px] font-semibold text-label">Exporter</h2>
          <p className="mb-4 text-[13px] text-label-2">
            Mêmes colonnes que l’import : un export modifié dans Excel se réimporte tel quel.
          </p>
          <div className="flex flex-wrap gap-3">
            <CsvExportButton path="/api/csv/export/occupations" label="Campagnes actives" />
            <CsvExportButton path="/api/csv/export/reservations" label="Demandes" />
          </div>
        </Card>
      </div>
    </AppLayout>
  );
}
