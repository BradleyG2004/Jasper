import { Upload } from 'pixelarticons/react';
import { useState } from 'react';
import type * as React from 'react';
import { Modal } from '@/components/ui/modal';
import type { ImportKind } from '@/lib/api';
import { CsvExportButton } from './CsvExportButton';
import { ImportReview } from './ImportReview';

interface ImportModalProps {
  kind: ImportKind;
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  /** How to fill the template, next to its download button. */
  help: React.ReactNode;
  templatePath: string;
}

/** An Excel import (template, file, review, validation) in a modal: planning, campaigns. */
export function ImportModal({
  kind,
  open,
  onClose,
  title,
  description,
  help,
  templatePath,
}: ImportModalProps) {
  const [file, setFile] = useState<File | null>(null);
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        setFile(null);
        onClose();
      }}
      title={title}
      description={description}
      className="max-w-2xl"
    >
      <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto text-[13px]">
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex-1 text-xs text-label-2">{help}</p>
          <CsvExportButton path={templatePath} label="Modèle Excel" />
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
            }}
          />
        </label>
        {/* A new file starts a new review. */}
        <ImportReview
          key={file ? `${file.name}-${String(file.lastModified)}` : 'none'}
          kind={kind}
          file={file}
        />
      </div>
    </Modal>
  );
}
