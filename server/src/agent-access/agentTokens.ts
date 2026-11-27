import { createHash, randomBytes } from 'crypto';

/** Every token starts with this, so it's recognisable (and secret scanners can find it). */
export const TOKEN_PREFIX = 'slp_';
/** How much of a token is kept in the clear to tell tokens apart. */
const SHOWN_CHARS = 12;

export const TOKEN_LIFETIMES_DAYS = [30, 90, 365] as const;
export type TokenLifetimeDays = (typeof TOKEN_LIFETIMES_DAYS)[number];
export const DEFAULT_TOKEN_LIFETIME_DAYS: TokenLifetimeDays = 90;
export const MAX_TOKENS_PER_USER = 10;

export function isTokenLifetime(days: number): days is TokenLifetimeDays {
  return (TOKEN_LIFETIMES_DAYS as readonly number[]).includes(days);
}

/** SHA-256 of a token, hex: what's stored and looked up. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** A new random token, the part of it shown in lists, and its hash. */
export function generateToken(): {
  token: string;
  prefix: string;
  hash: string;
} {
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
  return { token, prefix: token.slice(0, SHOWN_CHARS), hash: hashToken(token) };
}

/** The token from an "Authorization: Bearer slp_…" header, or null. */
export function bearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!match || !match[1].startsWith(TOKEN_PREFIX)) return null;
  return match[1];
}

/**
 * Calls allowed per token in a sliding minute. One API process keeps the counts; with
 * several, each allows this many, which is still a sane cap.
 */
export class TokenRateLimiter {
  private readonly calls = new Map<number, number[]>();
  private lastSweep = 0;

  constructor(
    private readonly perMinute: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Record a call; false when the token is over its limit. */
  allow(tokenId: number): boolean {
    const now = this.now();
    this.sweep(now);
    const recent = (this.calls.get(tokenId) ?? []).filter(
      (at) => now - at < 60_000,
    );
    if (recent.length >= this.perMinute) {
      this.calls.set(tokenId, recent);
      return false;
    }
    recent.push(now);
    this.calls.set(tokenId, recent);
    return true;
  }

  /** Tokens tracked now; for tests. */
  get size(): number {
    return this.calls.size;
  }

  /** At most once a minute, forget tokens with no call in the last minute. */
  private sweep(now: number): void {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [id, times] of this.calls) {
      if (times.every((at) => now - at >= 60_000)) this.calls.delete(id);
    }
  }
}
