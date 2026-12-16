import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PARAM_RELEASES } from './paramReleases.js';

void describe('PARAM_RELEASES', () => {
  void it('fits the unique (environment, release) key and holds real dates', () => {
    for (const [env, releases] of Object.entries(PARAM_RELEASES)) {
      const labels = releases.map(([label]) => label);
      assert.equal(new Set(labels).size, labels.length, `${env} lists a release twice`);
      for (const [label, day] of releases) {
        assert.ok(label.length <= 30, `${env} ${label}: longer than release_label`);
        assert.equal(new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10), day);
      }
    }
  });

  void it('applies the two confirmed fixes and uses the app codes', () => {
    assert.deepEqual(
      PARAM_RELEASES.FTPM?.find(([label]) => label === '4.38'),
      ['4.38', '2024-04-08'],
    );
    assert.deepEqual(
      PARAM_RELEASES.PROD?.find(([label]) => label === '4.46'),
      ['4.46', '2027-01-28'],
    );
    assert.equal(Object.keys(PARAM_RELEASES).filter((env) => /^(TST|MIG)/.test(env)).length, 0);
  });
});
