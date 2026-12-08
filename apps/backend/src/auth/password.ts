/**
 * argon2id password hashing with Node's built-in implementation (no native package).
 * Hashes are stored in the standard PHC string format, so the parameters travel with each
 * hash and can be raised later without breaking existing passwords.
 */
import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

export { isPasswordStrong } from '@eenv/shared/auth';

const argon2Async = promisify(argon2);

interface Argon2Cost {
  memory: number;
  passes: number;
  parallelism: number;
}

/** OWASP 2024 recommendation for argon2id: 19 MiB, 2 passes, 1 lane. */
const COST: Argon2Cost = { memory: 19_456, passes: 2, parallelism: 1 };
const SALT_BYTES = 16;
const HASH_BYTES = 32;

/** Stored for accounts that have no password yet (bootstrap): never verifies. */
export const NO_PASSWORD = '!';

const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

function derive(
  password: string,
  salt: Buffer,
  cost: Argon2Cost,
  hashBytes: number,
  pepper: Buffer | undefined,
): Promise<Buffer> {
  return argon2Async('argon2id', {
    message: password,
    nonce: salt,
    tagLength: hashBytes,
    ...cost,
    ...(pepper && { secret: pepper }),
  });
}

/** PHC strings use unpadded standard base64. */
function b64(bytes: Buffer): string {
  return bytes.toString('base64').replace(/=+$/, '');
}

export async function hashPassword(password: string, pepper?: Buffer): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const hash = await derive(password, salt, COST, HASH_BYTES, pepper);
  const { memory, passes, parallelism } = COST;
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${b64(salt)}$${b64(hash)}`;
}

/** Constant-time check of `password` against a stored PHC hash. */
export async function verifyPassword(
  stored: string,
  password: string,
  pepper?: Buffer,
): Promise<boolean> {
  const [, memory, passes, parallelism, salt, hash] = PHC.exec(stored) ?? [];
  if (!memory || !passes || !parallelism || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const cost = { memory: Number(memory), passes: Number(passes), parallelism: Number(parallelism) };
  const actual = await derive(password, Buffer.from(salt, 'base64'), cost, expected.length, pepper);
  return timingSafeEqual(actual, expected);
}
