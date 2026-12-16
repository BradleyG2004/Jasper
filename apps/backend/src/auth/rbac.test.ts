import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Request, Response } from 'express';
import type { Role } from '@eenv/shared';
import { HttpError } from '../http/errors.js';
import { requireAuth, requireRole } from './rbac.js';

function requestAs(role?: Role): Request {
  const user = role && {
    id: 'u1',
    email: 'u@x',
    displayName: 'U',
    role,
    lastLoginAt: null,
    isTestAccount: false,
  };
  return { user } as unknown as Request;
}

function statusOf(run: () => void): number {
  try {
    run();
    return 200;
  } catch (err) {
    assert.ok(err instanceof HttpError);
    return err.status;
  }
}

const res = {} as unknown as Response;
const next = () => undefined;

void describe('rbac', () => {
  void it('requireAuth: 401 without a user', () => {
    assert.equal(
      statusOf(() => requireAuth(requestAs(), res, next)),
      401,
    );
    assert.equal(
      statusOf(() => requireAuth(requestAs('demandeur'), res, next)),
      200,
    );
  });

  void it('requireRole("valideur"): 401 anonymous, 403 demandeur, OK valideur', () => {
    const guard = requireRole('valideur');
    assert.equal(
      statusOf(() => guard(requestAs(), res, next)),
      401,
    );
    assert.equal(
      statusOf(() => guard(requestAs('demandeur'), res, next)),
      403,
    );
    assert.equal(
      statusOf(() => guard(requestAs('valideur'), res, next)),
      200,
    );
  });
});
