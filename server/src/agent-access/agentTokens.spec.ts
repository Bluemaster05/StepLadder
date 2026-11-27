import {
  bearerToken,
  generateToken,
  hashToken,
  isTokenLifetime,
  TOKEN_PREFIX,
  TokenRateLimiter,
} from './agentTokens';

describe('generateToken', () => {
  it('makes a prefixed random token whose hash is what gets stored', () => {
    const a = generateToken();
    const b = generateToken();
    expect(a.token.startsWith(TOKEN_PREFIX)).toBe(true);
    expect(a.token).not.toBe(b.token);
    expect(a.prefix).toBe(a.token.slice(0, a.prefix.length));
    expect(a.hash).toBe(hashToken(a.token));
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('bearerToken', () => {
  it('reads a StepLadder token from the Authorization header', () => {
    expect(bearerToken('Bearer slp_abc')).toBe('slp_abc');
    expect(bearerToken('bearer   slp_abc ')).toBe('slp_abc');
  });

  it('ignores anything else', () => {
    expect(bearerToken(undefined)).toBeNull();
    expect(bearerToken('Bearer eyJhbGciOi')).toBeNull();
    expect(bearerToken('Basic slp_abc')).toBeNull();
    expect(bearerToken('Bearer slp_a slp_b')).toBeNull();
  });
});

describe('isTokenLifetime', () => {
  it('allows only the offered lifetimes', () => {
    expect(isTokenLifetime(90)).toBe(true);
    expect(isTokenLifetime(91)).toBe(false);
  });
});

describe('TokenRateLimiter', () => {
  it('allows so many calls a minute per token, then frees up', () => {
    let now = 0;
    const limiter = new TokenRateLimiter(2, () => now);
    expect(limiter.allow(1)).toBe(true);
    expect(limiter.allow(1)).toBe(true);
    expect(limiter.allow(1)).toBe(false);
    // Another token has its own count
    expect(limiter.allow(2)).toBe(true);
    now = 60_001;
    expect(limiter.allow(1)).toBe(true);
  });

  it('forgets tokens that stopped calling', () => {
    let now = 0;
    const limiter = new TokenRateLimiter(5, () => now);
    limiter.allow(1);
    limiter.allow(2);
    expect(limiter.size).toBe(2);
    now = 120_000;
    limiter.allow(3);
    expect(limiter.size).toBe(1);
  });
});
