import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashPassword, isPasswordStrong, NO_PASSWORD, verifyPassword } from './password.js';

const PASSWORD = 'Correct-horse-7';

void describe('hashPassword / verifyPassword', () => {
  void it('stores an argon2id PHC string with the OWASP parameters', async () => {
    const hash = await hashPassword(PASSWORD);
    assert.match(hash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
  });

  void it('accepts the right password and refuses a wrong one', async () => {
    const hash = await hashPassword(PASSWORD);
    assert.equal(await verifyPassword(hash, PASSWORD), true);
    assert.equal(await verifyPassword(hash, 'Correct-horse-8'), false);
  });

  void it('salts every hash', async () => {
    assert.notEqual(await hashPassword(PASSWORD), await hashPassword(PASSWORD));
  });

  void it('binds the hash to the pepper', async () => {
    const pepper = Buffer.from('a'.repeat(32));
    const hash = await hashPassword(PASSWORD, pepper);
    assert.equal(await verifyPassword(hash, PASSWORD, pepper), true);
    assert.equal(await verifyPassword(hash, PASSWORD), false);
    assert.equal(await verifyPassword(hash, PASSWORD, Buffer.from('b'.repeat(32))), false);
  });

  void it('never verifies an account without password or a malformed hash', async () => {
    assert.equal(await verifyPassword(NO_PASSWORD, PASSWORD), false);
    assert.equal(await verifyPassword('$argon2i$v=19$m=1,t=1,p=1$AAAA$AAAA', PASSWORD), false);
  });
});

void describe('isPasswordStrong', () => {
  void it('requires 10 characters, an uppercase letter, a digit and a special character', () => {
    assert.equal(isPasswordStrong('Abcdefgh1!'), true);
    assert.equal(isPasswordStrong('Abcdefg1!'), false, 'too short');
    assert.equal(isPasswordStrong('abcdefgh1!'), false, 'no uppercase');
    assert.equal(isPasswordStrong('Abcdefghi!'), false, 'no digit');
    assert.equal(isPasswordStrong('Abcdefghi1'), false, 'no special character');
  });
});
