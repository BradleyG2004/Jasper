import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'pixelarticons/react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { toast } from '@/components/ui/toast';
import { FormAlert } from '@/features/auth/FormAlert';
import { CsvExportButton } from '@/features/csv/CsvExportButton';
import { ResultTable } from '@/features/csv/CsvImportPage';
import { api } from '@/lib/api';
import { ENVIRONMENTS_KEY, RELEASES_KEY } from './envDisplay';

/** Valideurs import the P@ planning (table of the Excel's Param tab), .xlsx or CSV. */
export function PlanningImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const upload = useMutation({
    mutationFn: api.importPlanning,
    onSuccess: async (result) => {
      if (result.successCount === 0) return;
      await Promise.all(
        [ENVIRONMENTS_KEY, RELEASES_KEY, ['dashboard']].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      );
      toast(
        `Planning importé : ${String(result.successCount)} version(s) ajoutée(s) ou déplacée(s)`,
      );
    },
  });
  const close = () => {
    setFile(null);
    upload.reset();
    onClose();
  };
  const result = upload.data;
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title="Importer le planning des versions"
      description="Une ligne par version P@, une colonne par environnement, la date d’installation dans la case : le tableau de l’onglet Param de l’Excel."
    >
      <div className="flex flex-col gap-4 text-[13px]">
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex-1 text-xs text-label-2">
            Le modèle contient le planning actuel : complète-le ou corrige des dates, puis dépose-le
            tel quel (.xlsx) ou enregistré en « CSV UTF-8 ». Tout ou rien ; une case vide ne
            supprime rien.
          </p>
          <CsvExportButton path="/api/env-releases/template" label="Modèle Excel" />
        </div>
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-card border-2 border-dashed border-separator p-5 text-center text-label-2 focus-within:ring-4 focus-within:ring-ring">
          <Upload className="size-6" aria-hidden />
          <span>{file ? file.name : 'Choisir un fichier .xlsx ou .csv'}</span>
          <input
            type="file"
            accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              upload.reset();
            }}
          />
        </label>
        {upload.isError && <FormAlert>{upload.error.message}</FormAlert>}
        {result && (
          <ResultTable
            result={result}
            summary={
              result.failedRows.length > 0
                ? `Rien n’est importé : ${String(result.failedRows.length)} ligne(s) en erreur.`
                : `${String(result.added)} version(s) ajoutée(s), ${String(result.updated)} date(s) modifiée(s), ${String(result.unchanged)} inchangée(s).`
            }
          />
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            Fermer
          </Button>
          <Button
            disabled={!file || upload.isPending}
            onClick={() => {
              if (file) upload.mutate(file);
            }}
          >
            {upload.isPending ? 'Import…' : 'Importer'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
