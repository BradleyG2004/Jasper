import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Environment, Occupation } from '@eenv/shared';
import { dropSensitiveKeys, REMOVED_HOST, REMOVED_URL, Scrubber } from './scrubber.js';

const SECRETS = [
  'jean.dupont@malakoffhumanis.com',
  'marie.curie@malakoffhumanis.com',
  'formateur@ext-partner.fr',
  'srv-form01.mh.local',
  'db01.local',
  'ftpm.intra.mh.fr',
  '10.89.3.240',
  'http://10.89.3.240:3000',
  'https://checkenv.mh.fr/api/last',
  'fs01',
  'Service formation',
];

function occupation(overrides: Partial<Occupation> = {}): Occupation {
  return {
    id: '7c1e7c1e-0000-4000-8000-000000000001',
    environment: { id: 'env-1', code: 'FORM', label: 'Formation' },
    application: null,
    type: {
      id: 'type-1',
      code: 'utilisation',
      label: 'Utilisation',
      category: 'utilisation',
      colorHex: '#2964AE',
    },
    startAt: '2026-12-07T00:00:00.000Z',
    endAt: '2026-12-10T00:00:00.000Z',
    allDay: true,
    title: 'Formation sur srv-form01.mh.local (cf. https://checkenv.mh.fr/api/last)',
    description:
      'Contact formateur@ext-partner.fr, base db01.local:3306, IP 10.89.3.240, ' +
      'ftpm.intra.mh.fr, partage \\\\fs01\\recette, http://10.89.3.240:3000',
    authorUpn: 'jean.dupont@malakoffhumanis.com',
    requesterUpn: 'marie.curie@malakoffhumanis.com',
    reservationRequestId: null,
    requesterLabel: 'Service formation',
    status: 'active',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

void describe('Scrubber.scrubOccupation', () => {
  void it('lets no UPN, email, hostname, IP, URL or UNC path through', () => {
    const json = JSON.stringify(new Scrubber().scrubOccupation(occupation()));
    for (const secret of SECRETS) assert.ok(!json.includes(secret), `leaked: ${secret}`);
    assert.ok(!json.includes('@'), 'an @ survived');
    assert.ok(json.includes(REMOVED_HOST));
    assert.ok(json.includes(REMOVED_URL));
  });

  void it('replaces people with readable aliases', () => {
    const scrubbed = new Scrubber().scrubOccupation(occupation());
    assert.equal(scrubbed.authorUpn, 'author_a');
    assert.equal(scrubbed.requesterUpn, 'requester_a');
    assert.equal(scrubbed.requesterLabel, 'requester_label_a');
  });

  void it('keeps business content intact', () => {
    const scrubbed = new Scrubber().scrubOccupation(
      occupation({ title: 'Recette TPM v-janv27 (4.46), MAJ node.js', description: null }),
    );
    assert.equal(scrubbed.title, 'Recette TPM v-janv27 (4.46), MAJ node.js');
    assert.equal(scrubbed.environment.code, 'FORM');
    assert.equal(scrubbed.startAt, '2026-12-07T00:00:00.000Z');
  });

  void it('keeps null optional people as null', () => {
    const scrubbed = new Scrubber().scrubOccupation(
      occupation({ requesterUpn: null, requesterLabel: '  ' }),
    );
    assert.equal(scrubbed.requesterUpn, null);
    assert.equal(scrubbed.requesterLabel, null);
  });
});

void describe('Scrubber aliases', () => {
  void it('are stable within a session, whatever the case', () => {
    const scrubber = new Scrubber();
    const first = scrubber.alias('author', 'Jean.Dupont@malakoffhumanis.com');
    const again = scrubber.alias('author', 'jean.dupont@malakoffhumanis.com ');
    assert.equal(first, again);
  });

  void it('are injective: distinct people get distinct aliases', () => {
    const scrubber = new Scrubber();
    const aliases = new Set(
      Array.from({ length: 60 }, (_, i) => scrubber.alias('author', `user${i}@mh.fr`)),
    );
    assert.equal(aliases.size, 60);
    assert.ok(aliases.has('author_a') && aliases.has('author_z') && aliases.has('author_aa'));
  });

  void it('are independent between sessions', () => {
    const a = new Scrubber();
    const b = new Scrubber();
    a.alias('author', 'x@mh.fr');
    assert.equal(b.alias('author', 'y@mh.fr'), 'author_a');
    assert.equal(b.restore('author_a'), 'y@mh.fr');
  });
});

void describe('Scrubber.restore', () => {
  void it('puts the real values back and leaves unknown aliases alone', () => {
    const scrubber = new Scrubber();
    scrubber.scrubOccupation(occupation());
    assert.equal(
      scrubber.restore('Demandé par requester_label_a (author_a), pas author_q.'),
      'Demandé par Service formation (jean.dupont@malakoffhumanis.com), pas author_q.',
    );
  });

  void it('handles aliases split across streamed chunks', () => {
    const scrubber = new Scrubber();
    scrubber.scrubOccupation(occupation());
    const restorer = scrubber.createRestorer();
    const out = ['Pour requ', 'ester_label', '_a et aut', 'hor_a', '.'].map(restorer.push);
    out.push(restorer.flush());
    assert.equal(out.join(''), 'Pour Service formation et jean.dupont@malakoffhumanis.com.');
  });
});

void describe('Scrubber.scrubEnv and dropSensitiveKeys', () => {
  void it('drops url / host / endpoint fields at any depth', () => {
    const cleaned = dropSensitiveKeys({
      code: 'FTPM',
      baseUrl: 'http://x',
      nested: { dbHost: 'db01', healthEndpoint: '/h', keep: 1, list: [{ URI: 'u', ok: true }] },
    });
    assert.deepEqual(cleaned, { code: 'FTPM', nested: { keep: 1, list: [{ ok: true }] } });
  });

  void it('scrubs environment free text', () => {
    const env: Environment & { url: string } = {
      id: 'env-1',
      code: 'FTPM',
      label: 'TPM fonctionnel',
      description: 'Serveur ftpm.intra.mh.fr, admin ops@mh.fr',
      isActive: true,
      sortOrder: 10,
      capacityMode: null,
      maxConcurrent: null,
      currentRelease: null,
      nextRelease: null,
      url: 'http://ftpm.intra.mh.fr',
    };
    const json = JSON.stringify(new Scrubber().scrubEnv(env));
    assert.ok(!json.includes('ftpm.intra.mh.fr') && !json.includes('@'));
    assert.ok(!json.includes('"url"'));
  });
});
