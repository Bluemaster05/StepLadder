import { HttpException, HttpStatus } from '@nestjs/common';

/** Most keys one limiter remembers, so made-up addresses can't use up memory. */
const MAX_KEYS = 50_000;

/** 429, for a caller who has to wait before trying again. */
export class TooManyRequestsException extends HttpException {
  constructor(message: string) {
    super(message, HttpStatus.TOO_MANY_REQUESTS);
  }
}

/**
 * RATE_LIMITS=off turns the limits on sign-in, sign-up, email and uploads off, for load
 * tests that send everything from one address. Never set it on a public server.
 */
export function rateLimitsEnabled(env = process.env): boolean {
  return env.RATE_LIMITS?.trim().toLowerCase() !== 'off';
}

interface Window {
  count: number;
  endsAt: number;
}

/**
 * Counts what each key (an address, an account) did in the current window. Kept in memory:
 * StepLadder runs one API process, and a restart forgetting the counts is fine.
 */
export class RateLimiter {
  private readonly windows = new Map<string, Window>();
  private lastSweep = 0;

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Whether the key has used up its window. */
  isOver(key: string): boolean {
    return rateLimitsEnabled() && this.count(key) >= this.max;
  }

  /** Counts one use, whether or not the key is over. */
  hit(key: string): void {
    const now = this.now();
    this.sweep(now);
    const window = this.windows.get(key);
    if (window && window.endsAt > now) {
      window.count++;
      return;
    }
    this.windows.delete(key);
    // The oldest goes first: a Map keeps the order keys were added in
    if (this.windows.size >= MAX_KEYS) {
      const oldest = this.windows.keys().next();
      if (!oldest.done) this.windows.delete(oldest.value);
    }
    this.windows.set(key, { count: 1, endsAt: now + this.windowMs });
  }

  /** Takes back one use, when it turned out not to count. */
  undo(key: string): void {
    const window = this.windows.get(key);
    if (window && window.count > 0) window.count--;
  }

  /** Counts one use, or returns false without counting it when the key is over. */
  allow(key: string): boolean {
    if (this.isOver(key)) return false;
    this.hit(key);
    return true;
  }

  /** Forgets the key, e.g. once its owner has signed in. */
  clear(key: string): void {
    this.windows.delete(key);
  }

  /** Keys remembered now; for tests. */
  get size(): number {
    return this.windows.size;
  }

  private count(key: string): number {
    const window = this.windows.get(key);
    return window && window.endsAt > this.now() ? window.count : 0;
  }

  /** At most once a window, forget keys whose window has ended. */
  private sweep(now: number): void {
    if (now - this.lastSweep < this.windowMs) return;
    this.lastSweep = now;
    for (const [key, window] of this.windows) {
      if (window.endsAt <= now) this.windows.delete(key);
    }
  }
}
