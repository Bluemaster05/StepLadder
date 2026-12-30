import { afterEach, describe, expect, it, vi } from 'vitest';
import { clientAddress } from './clientAddress';
import { RateLimiter } from './rateLimiter';

describe('RateLimiter', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('allows up to the limit in a window, then again in the next one', () => {
    let now = 0;
    const limiter = new RateLimiter(2, 1000, () => now);
    expect([1, 2, 3].map(() => limiter.allow('a'))).toEqual([
      true,
      true,
      false,
    ]);
    expect(limiter.allow('b')).toBe(true);
    now = 1000;
    expect(limiter.allow('a')).toBe(true);
  });

  it('forgets a cleared key', () => {
    const limiter = new RateLimiter(1, 1000);
    limiter.hit('a');
    expect(limiter.isOver('a')).toBe(true);
    limiter.clear('a');
    expect(limiter.isOver('a')).toBe(false);
  });

  it('forgets keys whose window has ended, and never holds too many', () => {
    let now = 0;
    const limiter = new RateLimiter(1, 1000, () => now);
    for (let i = 0; i < 50_010; i++) limiter.hit(`key${i}`);
    expect(limiter.size).toBe(50_000);
    now = 2000;
    limiter.hit('later');
    expect(limiter.size).toBe(1);
  });

  it('is off when RATE_LIMITS=off', () => {
    vi.stubEnv('RATE_LIMITS', 'off');
    const limiter = new RateLimiter(1, 1000);
    expect([limiter.allow('a'), limiter.allow('a')]).toEqual([true, true]);
  });
});

describe('clientAddress', () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    ['::ffff:203.0.113.7', '203.0.113.7'],
    // One network is one visitor
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2'],
    ['2001:db8:1:2::9', '2001:db8:1:2'],
    ['2001:0db8::1', '2001:db8:0:0'],
    ['::1', '0:0:0:0'],
    ['fe80::1%eth0', 'fe80:0:0:0'],
    [undefined, 'unknown'],
  ])('%s is counted as %s', (ip, expected) => {
    expect(clientAddress(ip)).toBe(expected);
  });
});
