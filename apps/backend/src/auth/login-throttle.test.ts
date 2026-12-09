import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LoginThrottle } from './login-throttle.js';

const MINUTE = 60_000;

void describe('LoginThrottle', () => {
  void it('locks on the 5th failure within 15 min, for 30 min', () => {
    const throttle = new LoginThrottle();
    for (let i = 0; i < 4; i++) throttle.fail('a', i * MINUTE);
    assert.equal(throttle.retryAfter('a', 4 * MINUTE), 0);
    throttle.fail('a', 4 * MINUTE);
    assert.equal(throttle.retryAfter('a', 4 * MINUTE), 30 * 60);
    assert.equal(throttle.retryAfter('a', 34 * MINUTE), 0);
  });

  void it('forgets failures older than the window', () => {
    const throttle = new LoginThrottle();
    for (let i = 0; i < 4; i++) throttle.fail('a', 0);
    throttle.fail('a', 15 * MINUTE);
    assert.equal(throttle.retryAfter('a', 15 * MINUTE), 0);
  });

  void it('counts each email separately and clears on demand', () => {
    const throttle = new LoginThrottle({ attempts: 1, windowMs: MINUTE, lockMs: MINUTE });
    throttle.fail('a', 0);
    assert.ok(throttle.retryAfter('a', 0) > 0);
    assert.equal(throttle.retryAfter('b', 0), 0);
    throttle.clear('a');
    assert.equal(throttle.retryAfter('a', 0), 0);
  });

  void it('drops stale entries once it tracks many emails', () => {
    const throttle = new LoginThrottle({ attempts: 5, windowMs: MINUTE, lockMs: MINUTE });
    for (let i = 0; i <= 1_000; i++) throttle.fail(`old${i}`, 0);
    throttle.fail('new', 10 * MINUTE);
    throttle.fail('new2', 10 * MINUTE);
    const size = (throttle as unknown as { entries: Map<string, unknown> }).entries.size;
    assert.equal(size, 2);
  });
});
