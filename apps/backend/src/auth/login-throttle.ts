/**
 * Login brute-force guard, per email, in memory (single API process, no Redis): after
 * `attempts` failures within `windowMs`, the email is locked for `lockMs`.
 */
export interface ThrottlePolicy {
  attempts: number;
  windowMs: number;
  lockMs: number;
}

export const LOGIN_POLICY: ThrottlePolicy = {
  attempts: 5,
  windowMs: 15 * 60_000,
  lockMs: 30 * 60_000,
};

/** Past this many tracked emails, stale entries are dropped on the next failure. */
const PRUNE_ABOVE = 1_000;

interface Entry {
  failures: number[];
  lockedUntil: number;
}

export class LoginThrottle {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly policy = LOGIN_POLICY) {}

  /** Seconds left on the lock, 0 when the email may try. */
  retryAfter(email: string, now: number): number {
    const lockedUntil = this.entries.get(email)?.lockedUntil ?? 0;
    return lockedUntil > now ? Math.ceil((lockedUntil - now) / 1000) : 0;
  }

  fail(email: string, now: number): void {
    if (this.entries.size > PRUNE_ABOVE) this.prune(now);
    const failures = this.recentFailures(email, now);
    failures.push(now);
    const locked = failures.length >= this.policy.attempts;
    this.entries.set(email, {
      failures: locked ? [] : failures,
      lockedUntil: locked ? now + this.policy.lockMs : 0,
    });
  }

  clear(email: string): void {
    this.entries.delete(email);
  }

  private recentFailures(email: string, now: number): number[] {
    const failures = this.entries.get(email)?.failures ?? [];
    return failures.filter((t) => now - t < this.policy.windowMs);
  }

  private prune(now: number): void {
    for (const [email, entry] of this.entries) {
      if (entry.lockedUntil <= now && this.recentFailures(email, now).length === 0) {
        this.entries.delete(email);
      }
    }
  }
}
