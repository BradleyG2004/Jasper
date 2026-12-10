import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/field';
import { CsvExportButton } from './CsvExportButton';

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local day
const monthStart = () => `${today().slice(0, 8)}01`;

/** The signed-in user's requests and occupations over a period, as CSV. */
export function RecapDownloadCard() {
  const [start, setStart] = useState(monthStart);
  const [end, setEnd] = useState(today);
  const invalid = start === '' || end === '' || end < start;
  return (
    <Card>
      <h2 className="mb-1 text-[15px] font-semibold text-label">Mon récapitulatif</h2>
      <p className="mb-4 text-[13px] text-label-2">
        Tes demandes et occupations sur la période, en CSV (Excel).
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Du">
          {(control) => (
            <Input
              type="date"
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
              }}
              {...control}
            />
          )}
        </Field>
        <Field label="Au" error={end !== '' && end < start ? 'La fin précède le début' : undefined}>
          {(control) => (
            <Input
              type="date"
              value={end}
              onChange={(e) => {
                setEnd(e.target.value);
              }}
              {...control}
            />
          )}
        </Field>
      </div>
      <div className="mt-4">
        <CsvExportButton
          path="/api/me/recap"
          params={{ format: 'csv', period_start: start, period_end: end }}
          label="Télécharger le récap"
          disabled={invalid}
        />
      </div>
    </Card>
  );
}
