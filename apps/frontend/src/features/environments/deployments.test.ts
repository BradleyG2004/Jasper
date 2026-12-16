import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { EnvDeployment } from '@eenv/shared';
import { deployedApplications } from './deployments.ts';

const deployment = (
  id: string,
  applicationCode: string,
  applicationLabel: string,
  deployedOn: string,
): EnvDeployment => ({
  id,
  envCode: 'CTPM',
  applicationCode,
  applicationLabel,
  versionId: `v-${id}`,
  versionLabel: id,
  deployedOn,
  createdBy: null,
});

void describe('deployedApplications', () => {
  void it('keeps the latest deployment as current, the rest as history', () => {
    const [gd] = deployedApplications([
      deployment('8.2', 'PLEIADE-GD', 'Pléiade GD', '2026-05-04'),
      deployment('9.0', 'PLEIADE-GD', 'Pléiade GD', '2026-12-07'),
      deployment('8.3', 'PLEIADE-GD', 'Pléiade GD', '2026-10-19'),
    ]);
    assert.ok(gd);
    assert.equal(gd.current.versionLabel, '9.0');
    assert.deepEqual(
      gd.previous.map((d) => d.versionLabel),
      ['8.3', '8.2'],
    );
  });

  void it('sorts applications alphabetically by label', () => {
    const apps = deployedApplications([
      deployment('1', 'PLEIADE-GI', 'Pléiade GI', '2026-01-01'),
      deployment('2', 'ESRC', 'Pléiade ESRC', '2026-01-01'),
      deployment('3', 'AXERIA', 'Axeria', '2026-01-01'),
    ]);
    assert.deepEqual(
      apps.map((a) => a.applicationLabel),
      ['Axeria', 'Pléiade ESRC', 'Pléiade GI'],
    );
  });

  void it('keeps the API order for same-day deployments', () => {
    const [app] = deployedApplications([
      deployment('second', 'A', 'A', '2026-01-01'),
      deployment('first', 'A', 'A', '2026-01-01'),
    ]);
    assert.equal(app?.current.versionLabel, 'second');
  });
});
