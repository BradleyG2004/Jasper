import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { migFate } from '../environments/migCleanup.js';
import { vacationReason } from './legacyVacations.js';

void describe('vacationReason', () => {
  void it('joins title, description and requester', () => {
    assert.equal(
      vacationReason({ title: ' Batch ', description: 'v-janv27', requesterLabel: 'DPI' }),
      'Batch — v-janv27 (DPI)',
    );
  });
  void it('skips empty parts', () => {
    assert.equal(
      vacationReason({ title: 'Batch', description: '  ', requesterLabel: null }),
      'Batch',
    );
  });
  void it('cuts to 500 characters', () => {
    const reason = vacationReason({
      title: 'x'.repeat(600),
      description: null,
      requesterLabel: null,
    });
    assert.equal(reason.length, 500);
    assert.ok(reason.endsWith('…'));
  });
});

void describe('migFate', () => {
  void it('deletes an env without occupation nor request', () => {
    assert.equal(migFate({ occupations: 0, reservations: 0 }), 'delete');
  });
  void it('deactivates an env holding data', () => {
    assert.equal(migFate({ occupations: 1, reservations: 0 }), 'deactivate');
    assert.equal(migFate({ occupations: 0, reservations: 2 }), 'deactivate');
  });
});
