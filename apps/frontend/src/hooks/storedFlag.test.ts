import assert from 'node:assert/strict';
import { it } from 'node:test';
import { parseFlag } from './storedFlag.ts';

void it('reads 1 and 0, and falls back on anything else', () => {
  assert.equal(parseFlag('1', false), true);
  assert.equal(parseFlag('0', true), false);
  assert.equal(parseFlag(null, true), true);
  assert.equal(parseFlag('yes', false), false);
});
