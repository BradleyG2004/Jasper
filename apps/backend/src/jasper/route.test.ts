import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RateLimiter } from './route.js';

void describe('RateLimiter', () => {
  void it('lets 10 messages through per minute, refuses the 11th with the wait in seconds', () => {
    const limiter = new RateLimiter({ messages: 10, windowMs: 60_000 });
    for (let i = 0; i < 10; i++) assert.equal(limiter.hit('s', 1_000 + i * 1_000), 0);
    assert.equal(limiter.hit('s', 31_000), 30);
  });

  void it('accepts again once the oldest message leaves the window', () => {
    const limiter = new RateLimiter({ messages: 2, windowMs: 60_000 });
    limiter.hit('s', 0);
    limiter.hit('s', 10_000);
    assert.ok(limiter.hit('s', 59_000) > 0);
    assert.equal(limiter.hit('s', 60_001), 0);
  });

  void it('counts each session separately', () => {
    const limiter = new RateLimiter({ messages: 1, windowMs: 60_000 });
    assert.equal(limiter.hit('a', 0), 0);
    assert.equal(limiter.hit('b', 0), 0);
    assert.ok(limiter.hit('a', 1) > 0);
  });
});
