import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PoolConnection } from 'mysql2/promise';
import type { EnvVacation, Occupation, User } from '@eenv/shared';
import { campaignRows, parseCampaigns, resolveType } from './campaigns.js';
import {
  type EnvRef,
  type OccupationCandidate,
  reviewOccupations,
  type TypeRef,
} from './occupationPlan.js';

const env = (code: string, limit: number | null = 2, isActive = true): EnvRef => ({
  id: `env-${code}`,
  code,
  isActive,
  limit,
});
const ENVS = new Map([
  ['FTPM', env('FTPM')],
  ['CTPM', env('CTPM')],
  ['PROD', env('PROD', null)],
  ['MIG5', env('MIG5', 2, false)],
]);
const type = (
  code: string,
  label: string,
  category: TypeRef['category'] = 'intervention',
): TypeRef => ({
  id: `type-${code}`,
  code,
  label,
  category,
  requiresRequester: category === 'utilisation',
  blocks: code !== 'derogation',
});
const TYPES = new Map(
  [
    type('utilisation', 'Utilisation', 'utilisation'),
    type('refresh', 'Refresh'),
    type('version_upgrade', 'Montée de version'),
    type('update', 'MAJ'),
    type('derogation', 'Dérogations'),
    type('intervention', 'Intervention'),
  ].map((t) => [t.code, t]),
);
const REFS = { envs: ENVS, types: TYPES };
const HEADER = ['Env', 'Campagne', 'Début', 'Fin', 'Interlocuteur', 'Type', 'Utilisation'];

void describe('resolveType', () => {
  void it('reads Utilisation, a precise label, and infers an intervention from its title', () => {
    const code = (raw: string, title: string) => {
      const t = resolveType(raw, title, TYPES);
      return typeof t === 'string' ? t : t?.code;
    };
    assert.equal(code('Utilisation', 'Recette'), 'utilisation');
    assert.equal(code('MAJ', 'Mise à jour'), 'update');
    assert.equal(code('Intervention', 'REFRESH 4.44'), 'refresh');
    assert.equal(code('Intervention', 'Montée AD PROJ1'), 'version_upgrade');
    assert.equal(code('Intervention', 'Dérogations v-janv27 (4.46)'), 'derogation');
    assert.equal(code('Intervention', 'Vacations batch'), 'vacation');
    assert.equal(code('Intervention', 'Bascule APIM'), 'intervention');
    assert.equal(code('Atelier', 'x'), undefined);
  });
});

void describe('parseCampaigns', () => {
  void it('reads the Excel table under its title rows, vacations apart', () => {
    const { occupations, vacations, failedRows } = parseCampaigns(
      [
        ['', '', 'maj le 18/05/2026'],
        [],
        HEADER,
        ['TST', 'Recette  carte TP', '45901', '45945', 'Emma\nWilly', 'Utilisation', 'JDD limité'],
        ['CTPM', 'Vacations batch', '01/06/2026', '05/06/2026', 'ENV', 'Intervention', ''],
      ],
      REFS,
      'valideur@example.test',
    );
    assert.deepEqual(failedRows, []);
    assert.equal(occupations.length, 1);
    const [recette] = occupations;
    assert.equal(recette?.rowNumber, 4);
    assert.equal(recette.env.code, 'FTPM');
    assert.equal(recette.title, 'Recette carte TP');
    assert.equal(recette.start.toISOString(), '2025-09-01T00:00:00.000Z');
    // Fin is inclusive: stored as the next midnight.
    assert.equal(recette.end.toISOString(), '2025-10-16T00:00:00.000Z');
    assert.equal(recette.requesterLabel, 'Emma, Willy');
    assert.equal(recette.description, 'JDD limité');
    assert.deepEqual(vacations, [
      {
        rowNumber: 5,
        env: ENVS.get('CTPM'),
        startOn: '2026-06-01',
        endOn: '2026-06-05',
        reason: 'Vacations batch',
      },
    ]);
  });

  void it('reports what cannot be imported, line by line', () => {
    const { failedRows } = parseCampaigns(
      [
        HEADER,
        ['MIG5', 'Ancienne campagne', '01/02/2026', '05/02/2026', 'X', 'Utilisation', ''],
        ['CTPM', 'Pré Recette', '29/06/2026', '01/06/2026', 'X', 'Utilisation', ''],
        ['TST', 'Préparation v-oct', '21/09/2026', '02/102/206', 'ENV', 'Intervention', ''],
        ['CTPM', 'Sans interlocuteur', '01/02/2026', '05/02/2026', '', 'Utilisation', ''],
        ['PROD', 'Test en prod', '01/02/2026', '05/02/2026', 'X', 'Utilisation', ''],
      ],
      REFS,
      'valideur@example.test',
    );
    assert.deepEqual(failedRows, [
      { rowNumber: 2, errors: ['Env : MIG5 désactivé'] },
      { rowNumber: 3, errors: ['Fin (01/06/2026) avant le début (29/06/2026)'] },
      { rowNumber: 4, errors: ['Fin : date illisible « 02/102/206 »'] },
      { rowNumber: 5, errors: ['Interlocuteur : obligatoire pour Utilisation'] },
      { rowNumber: 6, errors: ['Env : la production n’est pas réservable'] },
    ]);
  });

  void it('refuses a table without its columns', () => {
    assert.throws(() => parseCampaigns([['Env', 'Campagne', 'Début']], REFS, 'v@x.test'), {
      status: 400,
      message: 'Colonnes manquantes : fin, type.',
    });
  });
});

const ACTOR = { id: 'u1', email: 'valideur@example.test' } as User;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const candidate = (
  rowNumber: number,
  title: string,
  start: string,
  end: string,
  typeCode = 'utilisation',
  envCode = 'CTPM',
): OccupationCandidate => ({
  rowNumber,
  env: ENVS.get(envCode) ?? env(envCode),
  type: TYPES.get(typeCode) ?? type(typeCode, typeCode),
  title,
  start: day(start),
  end: day(end),
  description: null,
  requesterUpn: null,
  requesterLabel: 'Équipe',
  authorUpn: ACTOR.email,
  appId: null,
  status: 'active',
});
const occupation = (
  id: string,
  title: string,
  start: string,
  end: string,
  category: 'utilisation' | 'intervention' = 'utilisation',
): Occupation =>
  ({
    id,
    title,
    startAt: `${start}T00:00:00.000Z`,
    endAt: `${end}T00:00:00.000Z`,
    environment: { id: 'env-CTPM', code: 'CTPM', label: 'CTPM' },
    type: { id: 't', code: category, label: category, category, colorHex: '#000' },
  }) as Occupation;

void describe('reviewOccupations', () => {
  const review = (existing: Occupation[], lines: OccupationCandidate[], blocking: string[] = []) =>
    reviewOccupations(
      ACTOR,
      { existing, blocking: new Set(blocking), vacations: [] },
      lines,
      [],
    ).map(({ key, status, issues, choices }) => ({
      key,
      status,
      issues,
      choices: choices.map((c) => c.value),
    }));

  void it('ignores what is already there, accents and spaces aside', () => {
    assert.deepEqual(
      review(
        [occupation('o1', 'Lisibilité des garanties', '2025-10-20', '2025-10-25')],
        [candidate(2, 'lisibilite  des garanties', '2025-10-20', '2025-10-25')],
      ),
      [{ key: '2', status: 'same', issues: [], choices: [] }],
    );
  });

  void it('offers to move a campaign found at other dates, or to add it', () => {
    assert.deepEqual(
      review(
        [occupation('o1', 'TPU v-nov', '2025-10-13', '2025-11-08')],
        [candidate(2, 'TPU v-nov', '2025-10-20', '2025-11-15')],
      ),
      [
        {
          key: '2',
          status: 'conflict',
          issues: ['Même campagne déjà au calendrier, autres dates : du 13/10/2025 au 07/11/2025'],
          choices: ['replace:o1', 'add', 'skip'],
        },
      ],
    );
  });

  void it('refuses two lines replacing the same campaign', async () => {
    const items = reviewOccupations(
      ACTOR,
      {
        existing: [occupation('o1', 'Refresh', '2025-10-13', '2025-10-15')],
        blocking: new Set(),
        vacations: [],
      },
      [
        candidate(2, 'Refresh', '2025-11-03', '2025-11-05'),
        candidate(3, 'Refresh', '2025-12-01', '2025-12-03'),
      ],
      [],
    );
    const conn = { execute: () => Promise.resolve([{}]) } as unknown as PoolConnection;
    const [first, second] = items.map((item) => item.writes['replace:o1']);
    assert.ok(first && second);
    assert.equal(await first(conn), 'updated');
    await assert.rejects(second(conn), { status: 409 });
  });

  void it('flags a duplicate line, an overloaded environment and a campaign during a refresh', () => {
    assert.deepEqual(
      review(
        [
          occupation('o1', 'A', '2026-03-02', '2026-03-07'),
          occupation('o2', 'Refresh 4.45', '2026-03-05', '2026-03-06', 'intervention'),
        ],
        [
          candidate(2, 'B', '2026-03-02', '2026-03-04'),
          candidate(3, 'B', '2026-03-02', '2026-03-04'),
          candidate(4, 'C', '2026-03-03', '2026-03-04'),
          candidate(5, 'D', '2026-03-05', '2026-03-06'),
        ],
        ['o2'],
      ),
      [
        { key: '2', status: 'new', issues: [], choices: [] },
        {
          key: '3',
          status: 'conflict',
          issues: ['En double dans le fichier (ligne 2)'],
          choices: ['skip', 'add'],
        },
        {
          key: '4',
          status: 'conflict',
          issues: ['Capacité dépassée sur CTPM : 3 utilisations le 03/03/2026 (max 2)'],
          choices: ['add', 'skip'],
        },
        {
          key: '5',
          status: 'conflict',
          issues: ['Pendant une intervention : Refresh 4.45 (du 05/03/2026 au 05/03/2026)'],
          choices: ['add', 'skip'],
        },
      ],
    );
  });
});

void describe('campaignRows', () => {
  void it('exports the calendar so that the import reads it back unchanged', () => {
    const occupations = [
      {
        ...occupation('o1', 'Recette B', '2026-03-09', '2026-03-14'),
        requesterLabel: 'Emma, Willy',
      },
      occupation('o2', 'Refresh 4.45', '2026-03-02', '2026-03-03', 'intervention'),
    ];
    const vacation = {
      envCode: 'FTPM',
      startDate: '2026-03-05',
      endDate: '2026-03-06',
      reason: 'Vacations 4.45',
    };
    const rows = campaignRows(occupations, [vacation as EnvVacation]);
    assert.deepEqual(
      rows.map((r) => r.slice(0, 6)),
      [
        ['CTPM', 'Refresh 4.45', '2026-03-02', '2026-03-02', '', 'intervention'],
        ['FTPM', 'Vacations 4.45', '2026-03-05', '2026-03-06', '', 'Vacation'],
        ['CTPM', 'Recette B', '2026-03-09', '2026-03-13', 'Emma, Willy', 'utilisation'],
      ],
    );

    const header = [...HEADER, 'Commentaire'];
    const back = parseCampaigns([header, ...rows], REFS, 'v@x.test');
    assert.deepEqual(back.failedRows, []);
    assert.deepEqual(
      back.occupations.map((c) => [
        c.env.code,
        c.title,
        c.start.toISOString(),
        c.end.toISOString(),
      ]),
      [...occupations].reverse().map((o) => [o.environment.code, o.title, o.startAt, o.endAt]),
    );
    assert.deepEqual(
      back.vacations.map((v) => [v.env.code, v.startOn, v.endOn, v.reason]),
      [['FTPM', '2026-03-05', '2026-03-06', 'Vacations 4.45']],
    );
  });
});
