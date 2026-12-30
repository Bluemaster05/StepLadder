import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { normalizeEmail } from '../common/functions/normalizeEmail';
import { hashPassword, verifyPassword } from '../common/functions/passwordHash';
import { TooManyRequestsException } from '../common/rateLimit/rateLimiter';
import { AccountEmailsService } from './account-emails.service';
import { EmailTokensService } from './email-tokens.service';
import { EmailTokenPurpose } from './entities/email-token.entity';
import { RefreshTokensService } from './refresh-tokens.service';
import { AuthLimitsService } from './auth-limits.service';
import { AuthService } from './auth.service';
import { SignUpDomainsService } from '../sign-up/sign-up-domains.service';
import { signUpRulesEnforced } from '../sign-up/signUpRules';
import { type JwtPayload } from '../common/types/JwtPayload.interface';

/**
 * What a person does with their own account: change their password, and through emailed
 * links verify their email, reset a forgotten password, choose a first password, and
 * change their email.
 */
@Injectable()
export class AccountService {
  constructor(
    private readonly em: EntityManager,
    private readonly usersService: UsersService,
    private readonly authService: AuthService,
    private readonly accountEmails: AccountEmailsService,
    private readonly emailTokens: EmailTokensService,
    private readonly refreshTokensService: RefreshTokensService,
    private readonly limits: AuthLimitsService,
    private readonly signUpDomains: SignUpDomainsService,
  ) {}

  /**
   * In production, refuses to sign in someone who hasn't verified their email, and sends them
   * another link unless they have had enough. Call once their password is known to be right.
   */
  async requireVerifiedEmail(user: User): Promise<void> {
    if (!signUpRulesEnforced() || user.emailVerifiedAt) return;
    const sentRecently = await this.accountEmails.sentRecently(
      user,
      EmailTokenPurpose.VERIFY_EMAIL,
    );
    if (!sentRecently && this.limits.canSendOwnEmail(user.id)) {
      await this.accountEmails.sendVerification(user);
    }
    throw new ForbiddenException(
      `Verify your email before logging in. Open the link sent to ${user.email}.`,
    );
  }

  /** Sends the signed-in user a new verification link. */
  async resendVerification(userId: number): Promise<void> {
    const user = await this.usersService.findOne(userId);
    if (user.emailVerifiedAt) {
      throw new ConflictException('Your email is already verified');
    }
    if (
      await this.accountEmails.sentRecently(
        user,
        EmailTokenPurpose.VERIFY_EMAIL,
      )
    ) {
      throw new TooManyRequestsException(
        'A link was just sent. Wait a minute before asking for another.',
      );
    }
    this.limits.ownEmail(user.id);
    await this.accountEmails.sendVerification(user);
  }

  /** Marks the email verified and joins the courses it was invited to. */
  async verifyEmail(rawToken: string): Promise<User> {
    return await this.em.transactional(async (em) => {
      const token = await this.emailTokens.consume(em, rawToken, [
        EmailTokenPurpose.VERIFY_EMAIL,
      ]);
      await this.usersService.setVerifiedEmail(
        em,
        token.user,
        token.user.email,
      );
      return token.user;
    });
  }

  /**
   * Emails a reset link if there is an account with this email. Says nothing either way,
   * so the form can't be used to find out who has an account.
   */
  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.usersService.findByEmail(email);
    if (
      !user ||
      (await this.accountEmails.sentRecently(
        user,
        EmailTokenPurpose.RESET_PASSWORD,
      ))
    ) {
      return;
    }
    await this.accountEmails.sendPasswordReset(user);
  }

  /**
   * Sets a new password from a reset or set-password link and signs the user out
   * everywhere. The link came to their inbox, so it also verifies their email.
   */
  async resetPassword(rawToken: string, password: string): Promise<User> {
    const purposes = [
      EmailTokenPurpose.RESET_PASSWORD,
      EmailTokenPurpose.SET_PASSWORD,
    ];
    // Before the hash, which anyone could otherwise ask for with a made-up link
    await this.emailTokens.check(rawToken, purposes);
    const hashedPassword = await hashPassword(password);
    return await this.em.transactional(async (em) => {
      const token = await this.emailTokens.consume(em, rawToken, purposes);
      const user = token.user;
      user.hashedPassword = hashedPassword;
      await this.usersService.setVerifiedEmail(em, user, user.email);
      await this.refreshTokensService.revokeAllForUser(user.id);
      await this.usersService.cancelEmailLinks(user.id);
      // Whoever got into the account may have made one of these
      await this.usersService.revokeAgentTokens(em, user.id);
      return user;
    });
  }

  /**
   * Changes the signed-in user's password and signs out their other sessions, keeping
   * the one they changed it from (`currentRefreshToken`).
   */
  async changePassword(
    currentUser: JwtPayload,
    currentPassword: string,
    password: string,
    currentRefreshToken?: string,
  ): Promise<void> {
    const user = await this.usersService.findOne(currentUser.id);
    // 400, not 401: the client takes a 401 as an expired session, refreshes and retries
    if (!(await verifyPassword(user.hashedPassword, currentPassword))) {
      throw new BadRequestException('Incorrect current password.');
    }
    await this.usersService.updatePassword(
      user.id,
      password,
      currentUser,
      currentRefreshToken,
    );
  }

  /**
   * Starts changing the signed-in user's email: the new address gets a link to confirm,
   * and the email only changes once it's used.
   */
  async requestEmailChange(
    userId: number,
    rawNewEmail: string,
    password: string,
  ): Promise<void> {
    const user = await this.usersService.findOne(userId);
    // Throws 401 for a wrong password
    await this.authService.validateUser(user.email, password);
    const newEmail = normalizeEmail(rawNewEmail);
    if (newEmail === user.email) {
      throw new ConflictException('That is already your email');
    }
    // Or an account made with a school email could move to any other
    await this.signUpDomains.assertAllowed(newEmail);
    if (await this.usersService.findByEmail(newEmail)) {
      throw new ConflictException(`User with email ${newEmail} already exists`);
    }
    if (
      await this.accountEmails.sentRecently(
        user,
        EmailTokenPurpose.CHANGE_EMAIL,
      )
    ) {
      throw new TooManyRequestsException(
        'A link was just sent. Wait a minute before asking for another.',
      );
    }
    this.limits.ownEmail(user.id);
    await this.accountEmails.sendEmailChange(user, newEmail);
  }

  /** Moves the account to the new email from a confirm link. It is verified by the link. */
  async confirmEmailChange(rawToken: string): Promise<User> {
    return await this.em.transactional(async (em) => {
      const token = await this.emailTokens.consume(em, rawToken, [
        EmailTokenPurpose.CHANGE_EMAIL,
      ]);
      const user = token.user;
      if (!token.newEmail) {
        throw new ConflictException('This link has no new email');
      }
      // A new address needs a new proof, even if the old one was verified
      user.emailVerifiedAt = null;
      await this.usersService.setVerifiedEmail(em, user, token.newEmail);
      // Reset links sent to the old address
      await this.usersService.cancelEmailLinks(user.id);
      return user;
    });
  }
}
