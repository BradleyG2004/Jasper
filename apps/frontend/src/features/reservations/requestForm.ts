// Pure logic of the demandeur form: its draft, the MEP warning, the busy environments.
import type { Occupation, OccupationType } from '@eenv/shared';

export interface AppRow {
  appCode: string;
  versionId: string;
}

export interface RequestDraft {
  form: {
    testType: string;
    teamName: string;
    envCode: string;
    startDate: string;
    endDate: string;
    mepDate: string;
    appsVersionsFreeText: string;
    note: string;
  };
  needsPerformance: boolean;
  apps: AppRow[];
}

export const EMPTY_DRAFT: RequestDraft = {
  form: {
    testType: '',
    teamName: '',
    envCode: '',
    startDate: '',
    endDate: '',
    mepDate: '',
    appsVersionsFreeText: '',
    note: '',
  },
  needsPerformance: false,
  apps: [],
};

/** One draft per account, so a shared browser never mixes two people's requests. */
export const draftKey = (userId: string) => `eenv:request-draft:${userId}`;

export function isEmptyDraft(draft: RequestDraft): boolean {
  return (
    Object.values(draft.form).every((value) => value.trim() === '') &&
    !draft.needsPerformance &&
    draft.apps.every((row) => row.appCode.trim() === '')
  );
}

/** The stored draft, or null when absent or unreadable (an older shape is dropped). */
export function parseDraft(raw: string | null): RequestDraft | null {
  if (raw === null) return null;
  try {
    const value = JSON.parse(raw) as Partial<RequestDraft>;
    const form = { ...EMPTY_DRAFT.form };
    for (const key of Object.keys(form) as (keyof RequestDraft['form'])[]) {
      const field = value.form?.[key];
      if (typeof field === 'string') form[key] = field;
    }
    const apps = Array.isArray(value.apps)
      ? value.apps.filter(
          (row): row is AppRow =>
            typeof row.appCode === 'string' && typeof row.versionId === 'string',
        )
      : [];
    const draft = { form, needsPerformance: value.needsPerformance === true, apps };
    return isEmptyDraft(draft) ? null : draft;
  } catch {
    return null;
  }
}

/** Not blocking: a MEP before the test starts is most likely a typo. */
export function mepWarning(startDate: string, mepDate: string): string | undefined {
  if (startDate === '' || mepDate === '' || mepDate >= startDate) return undefined;
  return 'La MEP précède le début du test : vérifie les dates.';
}

/**
 * Environments made unavailable on the period by an occupation (dérogations and vacations
 * do not count). The occupations are those of the period already.
 */
export function busyEnvCodes(
  occupations: readonly Pick<Occupation, 'environment' | 'type'>[],
  types: readonly Pick<OccupationType, 'code' | 'blocksAvailability'>[],
): Set<string> {
  const blocking = new Set(types.filter((t) => t.blocksAvailability).map((t) => t.code));
  return new Set(
    occupations.filter((o) => blocking.has(o.type.code)).map((o) => o.environment.code),
  );
}
