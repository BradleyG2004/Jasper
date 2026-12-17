import { Download } from 'pixelarticons/react';
import { type ComponentProps, useState } from 'react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { downloadCsv } from '@/lib/api';

interface CsvExportButtonProps {
  /** An /api/csv/export/* or /api/me/recap path. */
  path: string;
  params?: Record<string, string | undefined>;
  label?: string;
  disabled?: boolean;
  /** Toolbar look (the calendar's, beside « PDF »). */
  variant?: ComponentProps<typeof Button>['variant'];
  size?: ComponentProps<typeof Button>['size'];
  title?: string;
}

export function CsvExportButton({
  path,
  params,
  label = 'Exporter en CSV',
  disabled = false,
  variant = 'secondary',
  size,
  title,
}: CsvExportButtonProps) {
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    try {
      await downloadCsv(path, params);
    } catch (err) {
      toast(`Export impossible : ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button
      variant={variant}
      size={size}
      title={title}
      disabled={disabled || busy}
      onClick={() => void download()}
    >
      <Download aria-hidden /> {busy ? 'Export…' : label}
    </Button>
  );
}
