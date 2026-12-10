import type { JasperDraftFields, Occupation } from '@eenv/shared';
import type { OccupationPatch } from '@eenv/shared/reservations';

export interface OccupationFormValues {
  envCode: string;
  typeCode: string;
  /** Inclusive `YYYY-MM-DD` days. */
  startDate: string;
  endDate: string;
  title: string;
  description: string;
  requesterUpn: string;
}

/** The form's starting values; the last day is the one holding the exclusive end's previous instant. */
export function formOf(occupation: Occupation): OccupationFormValues {
  return {
    envCode: occupation.environment.code,
    typeCode: occupation.type.code,
    startDate: occupation.startAt.slice(0, 10),
    endDate: new Date(Date.parse(occupation.endAt) - 1).toISOString().slice(0, 10),
    title: occupation.title,
    description: occupation.description ?? '',
    requesterUpn: occupation.requesterUpn ?? '',
  };
}

/**
 * Only what changed: an untouched period is not sent, so editing the title of a half-day
 * occupation does not turn it into whole days.
 */
export function patchOf(
  before: OccupationFormValues,
  after: OccupationFormValues,
): OccupationPatch {
  const changed = (key: keyof OccupationFormValues) => before[key] !== after[key];
  return {
    ...(changed('envCode') && { envCode: after.envCode }),
    ...(changed('typeCode') && { typeCode: after.typeCode }),
    ...((changed('startDate') || changed('endDate')) && {
      startDate: after.startDate,
      endDate: after.endDate,
    }),
    ...(changed('title') && { title: after.title }),
    ...(changed('description') && { description: after.description }),
    ...(after.requesterUpn.trim() !== before.requesterUpn && {
      requesterUpn: after.requesterUpn.trim() || null,
    }),
  };
}

/** A Jasper draft's fields as form values (drafts carry no requester). */
export function formOfDraft(fields: JasperDraftFields): OccupationFormValues {
  return {
    envCode: fields.envCode,
    typeCode: fields.typeCode,
    startDate: fields.startDate,
    endDate: fields.endDate,
    title: fields.title,
    description: fields.description ?? '',
    requesterUpn: '',
  };
}

/** A Jasper update draft as a patch: the fields that differ from its « before ». */
export function patchOfDraft(before: JasperDraftFields, after: JasperDraftFields): OccupationPatch {
  return patchOf(formOfDraft(before), formOfDraft(after));
}
