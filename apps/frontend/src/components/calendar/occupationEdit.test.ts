import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { Occupation } from '@eenv/shared';
import { formOf, patchOf } from './occupationEdit.ts';

const occupation = {
  environment: { id: 'e', code: 'PERF', label: 'Performance' },
  type: {
    id: 't',
    code: 'refresh',
    label: 'Refresh',
    category: 'intervention',
    colorHex: '#000000',
  },
  startAt: '2027-03-05T08:00:00.000Z',
  endAt: '2027-03-05T12:00:00.000Z',
  title: 'Matin',
  description: null,
  requesterUpn: null,
} as unknown as Occupation;

void it('sends only the changed fields, and both dates together', () => {
  const before = formOf(occupation);
  assert.equal(before.endDate, '2027-03-05');
  assert.deepEqual(patchOf(before, { ...before, title: 'Après-midi' }), { title: 'Après-midi' });
  assert.deepEqual(patchOf(before, { ...before, endDate: '2027-03-06', requesterUpn: ' ' }), {
    startDate: '2027-03-05',
    endDate: '2027-03-06',
  });
  assert.deepEqual(patchOf(before, { ...before, requesterUpn: 'a@b.fr' }), {
    requesterUpn: 'a@b.fr',
  });
});

void it('reads an all-day end as the previous day', () => {
  const allDay = {
    ...occupation,
    startAt: '2027-03-01T00:00:00.000Z',
    endAt: '2027-03-03T00:00:00.000Z',
  };
  assert.equal(formOf(allDay).endDate, '2027-03-02');
});
