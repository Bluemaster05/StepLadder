import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, LockMode } from '@mikro-orm/postgresql';
import * as crypto from 'crypto';
import { EmailToken, EmailTokenPurpose } from './entities/email-token.entity';
import { User } from '../users/entities/user.entity';

const HOUR_MS = 60 * 60 * 1000;

/** How long each kind of link works */
export const EMAIL_TOKEN_TTL_MS: Record<EmailTokenPurpose, number> = {
  [EmailTokenPurpose.VERIFY_EMAIL]: 48 * HOUR_MS,
  [EmailTokenPurpose.RESET_PASSWORD]: 1 * HOUR_MS,
  [EmailTokenPurpose.SET_PASSWORD]: 7 * 24 * HOUR_MS,
  [EmailTokenPurpose.CHANGE_EMAIL]: 24 * HOUR_MS,
};

/** How soon the same link can be sent again, so nobody can flood an inbox */
export const EMAIL_TOKEN_COOLDOWN_MS = 60 * 1000;

export const INVALID_LINK_MESSAGE =
  'This link is invalid or has expired. Ask for a new one.';

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** One-time links sent by email: verify email, reset password, and so on. */
@Injectable()
export class EmailTokensService {
  constructor(private readonly em: EntityManager) {}

  /**
   * Makes a new link for the user and returns its raw token, to put in the email. Older
   * unused links with the same purpose stop working, so only the latest email's link does.
   */
  async create(
    user: User,
    purpose: EmailTokenPurpose,
    {
      newEmail = null,
      now = new Date(),
    }: { newEmail?: string | null; now?: Date } = {},
  ): Promise<string> {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    await this.em.nativeDelete(EmailToken, {
      user: user.id,
      $or: [{ purpose, usedAt: null }, { expiresAt: { $lt: now } }],
    });
    this.em.create(EmailToken, {
      user,
      purpose,
      tokenHash: hashToken(rawToken),
      newEmail,
      expiresAt: new Date(now.getTime() + EMAIL_TOKEN_TTL_MS[purpose]),
    });
    await this.em.flush();
    return rawToken;
  }

  /** Deletes the user's unused links that set a password or change the email. */
  async cancelAccessLinks(userId: number): Promise<void> {
    await this.em.nativeDelete(EmailToken, {
      user: userId,
      usedAt: null,
      purpose: {
        $in: [
          EmailTokenPurpose.RESET_PASSWORD,
          EmailTokenPurpose.SET_PASSWORD,
          EmailTokenPurpose.CHANGE_EMAIL,
        ],
      },
    });
  }

  /** Whether a link with this purpose was sent to the user in the last minute. */
  async sentRecently(
    userId: number,
    purpose: EmailTokenPurpose,
    now = new Date(),
  ): Promise<boolean> {
    const count = await this.em.count(EmailToken, {
      user: userId,
      purpose,
      createdAt: { $gt: new Date(now.getTime() - EMAIL_TOKEN_COOLDOWN_MS) },
    });
    return count > 0;
  }

  /** Throws 400 for a link that `consume` would refuse now, without using it up. */
  async check(
    rawToken: string,
    purposes: EmailTokenPurpose[],
    now = new Date(),
  ): Promise<void> {
    const usable = await this.em.count(EmailToken, {
      tokenHash: hashToken(rawToken),
      purpose: { $in: purposes },
      usedAt: null,
      expiresAt: { $gt: now },
    });
    if (usable === 0) throw new BadRequestException(INVALID_LINK_MESSAGE);
  }

  /**
   * Uses up a link: checks it is one of `purposes`, unused and unexpired, and marks it used.
   * Call inside a transaction (`em`) with the change the link makes, so a change that fails
   * to save leaves the link usable. Throws 400 for a bad link.
   */
  async consume(
    em: EntityManager,
    rawToken: string,
    purposes: EmailTokenPurpose[],
    now = new Date(),
  ): Promise<EmailToken> {
    // Locked, so the same link clicked twice at once is only used once
    // (the user is loaded after: Postgres won't lock rows across the join populate makes)
    const token = await em.findOne(
      EmailToken,
      { tokenHash: hashToken(rawToken) },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    );
    if (
      !token ||
      !purposes.includes(token.purpose) ||
      token.usedAt ||
      token.expiresAt <= now
    ) {
      throw new BadRequestException(INVALID_LINK_MESSAGE);
    }
    token.usedAt = now;
    await em.populate(token, ['user']);
    return token;
  }
}
