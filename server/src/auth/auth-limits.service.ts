import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { normalizeEmail } from '../common/functions/normalizeEmail';
import { clientAddress } from '../common/rateLimit/clientAddress';
import {
  RateLimiter,
  TooManyRequestsException,
} from '../common/rateLimit/rateLimiter';
import { knownBrowserId } from './knownBrowser';

const QUARTER_HOUR_MS = 15 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** Wrong passwords for one account from one address, before it has to wait. */
export const MAX_WRONG_PASSWORDS = 10;
/** The same for a browser that has signed in to the account before. */
export const MAX_WRONG_KNOWN_BROWSER = 20;

const WRONG_PASSWORD_STATUSES: number[] = [
  HttpStatus.UNAUTHORIZED,
  HttpStatus.BAD_REQUEST,
];

/** Who is trying to sign in. */
export interface Visitor {
  ip: string | undefined;
  /** The KNOWN_BROWSER_COOKIE cookie */
  browser: string | undefined;
}

type Limit = [limiter: RateLimiter, key: string];

/**
 * How often passwords can be tried, accounts made and links emailed.
 *
 * A whole class can share one address, and one of them could use up what the others need. So
 * the limits per address are far above what a class needs, end after 15 minutes, and don't
 * count for a browser that has signed in to the account before.
 */
@Injectable()
export class AuthLimitsService {
  private readonly wrongByAddress = new RateLimiter(300, QUARTER_HOUR_MS);
  private readonly wrongByAccountAndAddress = new RateLimiter(
    MAX_WRONG_PASSWORDS,
    QUARTER_HOUR_MS,
  );
  // Guessing from many addresses
  private readonly wrongByAccount = new RateLimiter(50, QUARTER_HOUR_MS);
  private readonly wrongByBrowser = new RateLimiter(
    MAX_WRONG_KNOWN_BROWSER,
    QUARTER_HOUR_MS,
  );
  private readonly wrongByUser = new RateLimiter(
    MAX_WRONG_PASSWORDS,
    QUARTER_HOUR_MS,
  );
  // Right ones too: each costs a hash, so nobody can sign in to their own account in a loop
  private readonly signIns = new RateLimiter(60, QUARTER_HOUR_MS);
  private readonly registrations = new RateLimiter(60, QUARTER_HOUR_MS);
  private readonly resetEmails = new RateLimiter(30, QUARTER_HOUR_MS);
  private readonly ownEmails = new RateLimiter(5, HOUR_MS);

  /** Runs `check`, which signs in and throws a 401 for a wrong password, unless over a limit. */
  async signIn<T>(
    visitor: Visitor,
    email: string,
    check: () => Promise<T>,
  ): Promise<T> {
    const address = clientAddress(visitor.ip);
    const account = normalizeEmail(email);
    const both = `${address} ${account}`;
    const browser = knownBrowserId(visitor.browser, account);
    if (!this.signIns.allow(both)) throw tooManyTries();
    if (browser) {
      return await this.countingWrong([[this.wrongByBrowser, browser]], check);
    }
    const result = await this.countingWrong(
      [
        [this.wrongByAddress, address],
        [this.wrongByAccountAndAddress, both],
        [this.wrongByAccount, account],
      ],
      check,
    );
    this.wrongByAccountAndAddress.clear(both);
    return result;
  }

  /**
   * Runs `check`, where someone signed in gives their password again and a wrong one throws
   * a 400 or 401. They may be at someone else's computer, so it is limited too.
   */
  async ownPassword<T>(userId: number, check: () => Promise<T>): Promise<T> {
    return await this.countingWrong(
      [[this.wrongByUser, String(userId)]],
      check,
    );
  }

  /** Counts a new account. Each one also emails an address the visitor typed. */
  registration(ip: string | undefined): void {
    if (!this.registrations.allow(clientAddress(ip))) throw tooMany();
  }

  /** Counts a password reset email. */
  resetEmail(ip: string | undefined): void {
    if (!this.resetEmails.allow(clientAddress(ip))) throw tooMany();
  }

  /**
   * Counts a link a user has sent to an address they typed: to verify it, or to move their
   * account to it. It may not be theirs.
   */
  ownEmail(userId: number): void {
    if (!this.canSendOwnEmail(userId)) {
      throw new TooManyRequestsException(
        'Too many requests. Try again in an hour.',
      );
    }
  }

  /** The same, answering false instead of throwing. */
  canSendOwnEmail(userId: number): boolean {
    return this.ownEmails.allow(String(userId));
  }

  /**
   * Every try counts as wrong until it turns out not to be, so sending many at once gets no
   * further than one at a time.
   */
  private async countingWrong<T>(
    limits: Limit[],
    check: () => Promise<T>,
  ): Promise<T> {
    if (limits.some(([limiter, key]) => limiter.isOver(key))) {
      throw tooManyTries();
    }
    for (const [limiter, key] of limits) limiter.hit(key);
    const notWrong = () => {
      for (const [limiter, key] of limits) limiter.undo(key);
    };
    try {
      const result = await check();
      notWrong();
      return result;
    } catch (err) {
      const wasWrong =
        err instanceof HttpException &&
        WRONG_PASSWORD_STATUSES.includes(err.getStatus());
      if (!wasWrong) notWrong();
      throw err;
    }
  }
}

function tooManyTries() {
  return new TooManyRequestsException(
    'Too many failed attempts. Try again in 15 minutes.',
  );
}

function tooMany() {
  return new TooManyRequestsException(
    'Too many requests. Try again in 15 minutes.',
  );
}
