import type { Request } from 'express';
import type { Role } from '@eenv/shared';
import { HttpError } from '../http/errors.js';
import type { AuthProvider, AuthUser } from './AuthProvider.js';

const ROLES: readonly Role[] = ['viewer', 'editor', 'admin'];
const DEFAULT_UPN = 'dev.local@malakoffhumanis.com';

function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

/** Dev-only provider: trusts the `X-Mock-User` / `X-Mock-Role` headers. */
export class MockAuthProvider implements AuthProvider {
  readonly name = 'mock';

  constructor(private readonly defaultRole: Role) {}

  authenticate(req: Request): Promise<AuthUser> {
    const upn = req.get('X-Mock-User')?.trim() ?? '';
    const rawRole = req.get('X-Mock-Role')?.trim().toLowerCase() ?? '';

    if (rawRole !== '' && !isRole(rawRole)) {
      throw new HttpError(
        400,
        'INVALID_MOCK_ROLE',
        `X-Mock-Role must be one of ${ROLES.join(', ')}`,
      );
    }

    return Promise.resolve({
      upn: upn === '' ? DEFAULT_UPN : upn,
      role: rawRole === '' ? this.defaultRole : rawRole,
    });
  }
}
