import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'pixelarticons/react';
import { useState } from 'react';
import type * as React from 'react';
import type { RequestOptionKind } from '@eenv/shared';
import { requestOptionInputSchema } from '@eenv/shared/reservations';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { describeApiError } from '@/features/auth/formErrors';
import { api } from '@/lib/api';
import { REQUEST_OPTIONS_KEY } from './catalogKeys';

const TITLES: Record<RequestOptionKind, { title: string; placeholder: string }> = {
  team: { title: 'Équipes', placeholder: 'Nouvelle équipe' },
  test_type: { title: 'Types de test', placeholder: 'Nouveau type de test' },
};

/** One list of the demandeur form (teams or test types): add, retire, bring back. */
export function RequestOptionsCard({ kind }: { kind: RequestOptionKind }) {
  const queryClient = useQueryClient();
  const options = useQuery({ queryKey: REQUEST_OPTIONS_KEY, queryFn: api.requestOptions });
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string>();
  const refresh = () => queryClient.invalidateQueries({ queryKey: REQUEST_OPTIONS_KEY });
  const add = useMutation({
    mutationFn: (value: string) => api.addRequestOption({ kind, label: value }),
    onSuccess: async (option) => {
      await refresh();
      setLabel('');
      toast(`« ${option.label} » ajouté`);
    },
    onError: (err) => {
      setError(describeApiError(err).message);
    },
  });
  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.setRequestOptionActive(id, isActive),
    onSuccess: refresh,
    onError: (err) => {
      toast(describeApiError(err).message ?? 'Modification impossible', 'error');
    },
  });
  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = requestOptionInputSchema.safeParse({ kind, label });
    setError(parsed.success ? undefined : parsed.error.issues[0]?.message);
    if (parsed.success) add.mutate(parsed.data.label);
  }
  const list = (options.data ?? []).filter((o) => o.kind === kind);
  const { title, placeholder } = TITLES[kind];
  return (
    <Card className="p-0">
      <header className="border-b border-separator px-4 py-3">
        <h2 className="text-[15px] font-semibold text-label">{title}</h2>
        <p className="text-xs text-label-2">
          Proposés dans le formulaire de demande. Retirer une valeur la garde sur les demandes
          passées.
        </p>
      </header>
      <ul className="divide-y divide-separator">
        {list.map((option) => (
          <li key={option.id} className="flex items-center gap-2 px-4 py-2 text-[13px]">
            <span className={option.isActive ? 'flex-1 text-label' : 'flex-1 text-label-3'}>
              {option.label}
            </span>
            {!option.isActive && <Badge>Retiré</Badge>}
            <Button
              variant="ghost"
              size="sm"
              disabled={toggle.isPending}
              onClick={() => {
                toggle.mutate({ id: option.id, isActive: !option.isActive });
              }}
            >
              {option.isActive ? 'Retirer' : 'Rétablir'}
            </Button>
          </li>
        ))}
      </ul>
      <form onSubmit={submit} noValidate className="flex gap-2 border-t border-separator p-3">
        <Input
          aria-label={placeholder}
          aria-invalid={error !== undefined}
          placeholder={placeholder}
          maxLength={120}
          value={label}
          onChange={(event) => {
            setLabel(event.target.value);
          }}
        />
        <Button type="submit" variant="secondary" disabled={add.isPending}>
          <Plus aria-hidden /> Ajouter
        </Button>
      </form>
      {error !== undefined && (
        <p role="alert" className="px-4 pb-3 text-xs text-danger">
          {error}
        </p>
      )}
    </Card>
  );
}
