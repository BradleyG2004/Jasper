import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Occupation } from '@eenv/shared';
import { busyEnvCodes, EMPTY_DRAFT, mepWarning, parseDraft } from './requestForm.ts';

void describe('request draft', () => {
  void it('restores a stored draft and ignores unknown or broken data', () => {
    const stored = JSON.stringify({
      form: { ...EMPTY_DRAFT.form, teamName: 'DPI', stray: 'x' },
      needsPerformance: true,
      apps: [{ appCode: 'PLEIADE-GD', versionId: '' }, { appCode: 3 }],
    });
    const draft = parseDraft(stored);
    assert.ok(draft);
    assert.equal(draft.form.teamName, 'DPI');
    assert.equal(draft.needsPerformance, true);
    assert.equal(draft.apps.length, 1);
    assert.equal(parseDraft('{oops'), null);
    assert.equal(parseDraft(null), null);
    assert.equal(parseDraft(JSON.stringify(EMPTY_DRAFT)), null, 'an empty draft is no draft');
  });
});

void describe('mepWarning', () => {
  void it('warns only when the MEP is before the start', () => {
    assert.ok(mepWarning('2027-01-10', '2027-01-09'));
    assert.equal(mepWarning('2027-01-10', '2027-01-10'), undefined);
    assert.equal(mepWarning('', '2027-01-09'), undefined);
  });
});

void describe('busyEnvCodes', () => {
  void it('counts only the types that make the environment unavailable', () => {
    const occupation = (env: string, type: string) =>
      ({ environment: { code: env }, type: { code: type } }) as Occupation;
    const busy = busyEnvCodes(
      [occupation('PERF', 'utilisation'), occupation('CTPM', 'derogation')],
      [
        { code: 'utilisation', blocksAvailability: true },
        { code: 'derogation', blocksAvailability: false },
      ],
    );
    assert.deepEqual([...busy], ['PERF']);
  });
});
