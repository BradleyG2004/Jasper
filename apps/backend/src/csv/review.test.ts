import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Pool, PoolConnection } from 'mysql2/promise';
import type { ImportDecisions } from '@eenv/shared';
import { ADD, applyPlan, type ImportPlan, type PlannedItem, SKIP } from './review.js';

/** A pool whose one connection records the transaction steps. */
function fakePool(steps: string[]): Pool {
  const conn = {
    beginTransaction: () => Promise.resolve(steps.push('begin')),
    commit: () => Promise.resolve(steps.push('commit')),
    rollback: () => Promise.resolve(steps.push('rollback')),
    release: () => undefined,
  } as unknown as PoolConnection;
  return { getConnection: () => Promise.resolve(conn) } as unknown as Pool;
}

function item(key: string, status: PlannedItem['status'], steps: string[]): PlannedItem {
  return {
    key,
    rowNumber: Number(key),
    label: `ligne ${key}`,
    status,
    issues: [],
    choices:
      status === 'conflict'
        ? [
            { value: 'file', label: 'Prendre le fichier' },
            { value: SKIP, label: 'Ignorer' },
          ]
        : [],
    writes: {
      [ADD]: () => {
        steps.push(`add ${key}`);
        return Promise.resolve('added' as const);
      },
      file: () => {
        steps.push(`update ${key}`);
        return Promise.resolve('updated' as const);
      },
    },
  };
}

void describe('applyPlan', () => {
  void it('adds new lines unless left out, runs the chosen fix, ignores the rest', async () => {
    const steps: string[] = [];
    const plan: ImportPlan = {
      items: [
        item('2', 'new', steps),
        item('3', 'new', steps),
        item('4', 'same', steps),
        item('5', 'conflict', steps),
        item('6', 'conflict', steps),
      ],
      failedRows: [],
    };
    const outcome = await applyPlan(fakePool(steps), plan, { 3: SKIP, 5: 'file', 6: SKIP });
    assert.deepEqual(outcome, { added: 1, updated: 1, skipped: 3 });
    assert.deepEqual(steps, ['begin', 'add 2', 'update 5', 'commit']);
  });

  void it('writes nothing while a conflict has no valid choice', async () => {
    const steps: string[] = [];
    const plan: ImportPlan = {
      items: [item('2', 'new', steps), item('5', 'conflict', steps)],
      failedRows: [],
    };
    for (const decisions of [{}, { 5: 'replace:someone-else' }] as ImportDecisions[]) {
      await assert.rejects(applyPlan(fakePool(steps), plan, decisions), {
        status: 409,
        details: { missing: ['ligne 5 : ligne 5'] },
      });
    }
    assert.deepEqual(steps, []);
  });

  void it('rolls everything back when a write fails', async () => {
    const steps: string[] = [];
    const broken = item('3', 'new', steps);
    broken.writes[ADD] = () => Promise.reject(new Error('boom'));
    const plan: ImportPlan = { items: [item('2', 'new', steps), broken], failedRows: [] };
    await assert.rejects(applyPlan(fakePool(steps), plan, {}), /boom/);
    assert.deepEqual(steps, ['begin', 'add 2', 'rollback']);
  });
});
