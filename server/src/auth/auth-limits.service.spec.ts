import { ConflictException, UnauthorizedException } from '@nestjs/common';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from 'vitest';
import { TooManyRequestsException } from '../common/rateLimit/rateLimiter';
import {
  AuthLimitsService,
  MAX_WRONG_KNOWN_BROWSER,
  MAX_WRONG_PASSWORDS,
} from './auth-limits.service';
import { knownBrowserCode, knownBrowserId } from './knownBrowser';

const CAMPUS = '203.0.113.7';
const ELSEWHERE = '198.51.100.1';

describe('AuthLimitsService', () => {
  let limits: AuthLimitsService;
  const wrong = () => Promise.reject(new UnauthorizedException());
  const right = () => Promise.resolve('user');

  beforeEach(() => {
    vi.stubEnv('JWT_SECRET', 'test-secret');
    limits = new AuthLimitsService();
  });

  afterEach(() => vi.unstubAllEnvs());

  const signIn = (
    email: string,
    check: () => Promise<unknown>,
    { ip = CAMPUS, browser }: { ip?: string; browser?: string } = {},
  ) => limits.signIn({ ip, browser }, email, check);

  const guess = async (
    times: number,
    email = 'a@x.edu',
    from: { ip?: string; browser?: string } = {},
    check: Mock<() => Promise<unknown>> = vi.fn(wrong),
  ) => {
    await Promise.allSettled(
      Array.from({ length: times }, () => signIn(email, check, from)),
    );
    return check.mock.calls.length;
  };

  it('stops guesses at one account, even sent all at once', async () => {
    expect(await guess(50)).toBe(MAX_WRONG_PASSWORDS);
    // The right password doesn't get in either, or a guess that worked would show
    await expect(signIn(' A@X.edu ', right)).rejects.toBeInstanceOf(
      TooManyRequestsException,
    );
    // The owner somewhere else, and the rest of the class, aren't affected
    await expect(signIn('a@x.edu', right, { ip: ELSEWHERE })).resolves.toBe(
      'user',
    );
    await expect(signIn('b@x.edu', right)).resolves.toBe('user');
  });

  it('starts over after signing in', async () => {
    await guess(MAX_WRONG_PASSWORDS - 1);
    await signIn('a@x.edu', right);
    await guess(MAX_WRONG_PASSWORDS - 1);
    await expect(signIn('a@x.edu', right)).resolves.toBe('user');
  });

  it('counts only wrong passwords', async () => {
    for (let i = 0; i < MAX_WRONG_PASSWORDS + 1; i++) {
      await expect(
        signIn('a@x.edu', () => Promise.reject(new ConflictException())),
      ).rejects.toBeInstanceOf(ConflictException);
    }
  });

  describe('when someone on the same network, or many, use up the tries', () => {
    const exhaust = async () => {
      await guess(MAX_WRONG_PASSWORDS, 'prof@x.edu');
      for (let i = 0; i < 300; i++) await guess(1, `made-up-${i}@x.edu`);
      for (let i = 0; i < 50; i++) {
        await guess(1, 'prof@x.edu', { ip: `192.0.2.${i}` });
      }
    };

    it('stops new browsers', async () => {
      await exhaust();
      await expect(signIn('new@x.edu', right)).rejects.toBeInstanceOf(
        TooManyRequestsException,
      );
      await expect(
        signIn('prof@x.edu', right, { ip: ELSEWHERE }),
      ).rejects.toBeInstanceOf(TooManyRequestsException);
    });

    it('lets in browsers that have signed in to the account before', async () => {
      const browser = knownBrowserCode('prof@x.edu');
      await exhaust();
      await expect(signIn('Prof@x.edu', right, { browser })).resolves.toBe(
        'user',
      );
      // Their own counter still stops guessing from that browser
      expect(await guess(50, 'prof@x.edu', { browser })).toBe(
        MAX_WRONG_KNOWN_BROWSER,
      );
    });
  });

  it("doesn't let one person use up everyone's sign-ins by signing in", async () => {
    let refused = 0;
    for (let i = 0; i < 600; i++) {
      await signIn('loop@x.edu', right).catch(() => refused++);
    }
    expect(refused).toBe(540);
    await expect(signIn('b@x.edu', right)).resolves.toBe('user');
  });

  it("limits someone signed in guessing the account's password", async () => {
    const check = vi.fn(wrong);
    for (let i = 0; i < 20; i++) {
      await limits.ownPassword(1, check).catch(() => undefined);
    }
    expect(check).toHaveBeenCalledTimes(MAX_WRONG_PASSWORDS);
    await expect(limits.ownPassword(2, right)).resolves.toBe('user');
  });

  it('limits new accounts, reset emails and links to typed addresses', () => {
    const uses = (use: () => void) => {
      for (let i = 0; i < 1000; i++) {
        try {
          use();
        } catch {
          return i;
        }
      }
      return Infinity;
    };
    expect(uses(() => limits.registration(CAMPUS))).toBe(60);
    expect(uses(() => limits.resetEmail(CAMPUS))).toBe(30);
    expect(uses(() => limits.ownEmail(1))).toBe(5);
    expect(() => limits.ownEmail(2)).not.toThrow();
  });
});

describe('knownBrowserId', () => {
  beforeEach(() => vi.stubEnv('JWT_SECRET', 'test-secret'));
  afterEach(() => vi.unstubAllEnvs());

  it('takes only a cookie made for that account', () => {
    const code = knownBrowserCode('ada@x.edu');
    expect(knownBrowserId(code, ' Ada@X.edu')).toBe(code.split('.')[0]);
    expect(knownBrowserId(code, 'someone@x.edu')).toBeNull();
    for (const bad of [undefined, '', 'x', 'x.y', `${code}.z`, `a${code}`]) {
      expect(knownBrowserId(bad, 'ada@x.edu')).toBeNull();
    }
    vi.stubEnv('JWT_SECRET', 'another');
    expect(knownBrowserId(code, 'ada@x.edu')).toBeNull();
  });
});
