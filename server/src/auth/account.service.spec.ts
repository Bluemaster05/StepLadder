import {
  BadRequestException,
  ConflictException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { AccountService } from './account.service';
import { EmailToken, EmailTokenPurpose } from './entities/email-token.entity';
import { User } from '../users/entities/user.entity';
import { Role } from '../users/enums/role.enum';
import type { UsersService } from '../users/users.service';
import type { SignUpDomainsService } from '../sign-up/sign-up-domains.service';
import { AuthLimitsService } from './auth-limits.service';
import type { AuthService } from './auth.service';
import type { AccountEmailsService } from './account-emails.service';
import type { EmailTokensService } from './email-tokens.service';
import type { RefreshTokensService } from './refresh-tokens.service';
import { stub } from '../test-utils/stub';
import {
  asEntityManager,
  createMockEntityManager,
  type MockEntityManager,
} from '../test-utils/mock-entity-manager';

vi.mock('argon2', () => ({ hash: vi.fn(), verify: vi.fn() }));

describe('AccountService', () => {
  let em: MockEntityManager;
  let service: AccountService;
  let user: User;
  const users = {
    findOne: vi.fn(),
    findByEmail: vi.fn(),
    setVerifiedEmail: vi.fn(),
    updatePassword: vi.fn(),
    cancelEmailLinks: vi.fn(),
    revokeAgentTokens: vi.fn(),
  };
  const auth = { validateUser: vi.fn() };
  const emails = {
    sendVerification: vi.fn(),
    sendPasswordReset: vi.fn(),
    sendEmailChange: vi.fn(),
    sentRecently: vi.fn(),
  };
  const assertAllowed = vi.fn();
  const tokens = { consume: vi.fn(), check: vi.fn() };
  const refreshTokens = { revokeAllForUser: vi.fn() };

  const tokenFor = (
    purpose: EmailTokenPurpose,
    newEmail: string | null = null,
  ) => Object.assign(new EmailToken(), { id: 1, user, purpose, newEmail });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(argon2.hash).mockResolvedValue('new-hash');
    emails.sentRecently.mockResolvedValue(false);
    user = Object.assign(new User(), {
      id: 7,
      email: 'ada@example.com',
      firstName: 'Ada',
      roles: [Role.STUDENT],
      hashedPassword: 'old-hash',
      emailVerifiedAt: null,
    });
    users.findOne.mockResolvedValue(user);
    em = createMockEntityManager();
    service = new AccountService(
      asEntityManager(em),
      stub<UsersService>(users),
      stub<AuthService>(auth),
      stub<AccountEmailsService>(emails),
      stub<EmailTokensService>(tokens),
      stub<RefreshTokensService>(refreshTokens),
      new AuthLimitsService(),
      stub<SignUpDomainsService>({ assertAllowed }),
    );
  });

  describe('requireVerifiedEmail', () => {
    afterEach(() => vi.unstubAllEnvs());

    it('lets anyone in while developing, and verified people in production', async () => {
      await service.requireVerifiedEmail(user);
      vi.stubEnv('NODE_ENV', 'production');
      user.emailVerifiedAt = new Date();
      await service.requireVerifiedEmail(user);
      expect(emails.sendVerification).not.toHaveBeenCalled();
    });

    it('sends others a new link, a few times an hour', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      for (let i = 0; i < 8; i++) {
        await expect(service.requireVerifiedEmail(user)).rejects.toThrow(
          'Verify your email',
        );
      }
      expect(emails.sendVerification).toHaveBeenCalledTimes(5);
    });
  });

  describe('resendVerification', () => {
    it('sends a new link', async () => {
      await service.resendVerification(7);
      expect(emails.sendVerification).toHaveBeenCalledWith(user);
    });

    it('refuses when already verified', async () => {
      user.emailVerifiedAt = new Date();
      await expect(service.resendVerification(7)).rejects.toThrow(
        ConflictException,
      );
      expect(emails.sendVerification).not.toHaveBeenCalled();
    });

    it('refuses a second request within the minute', async () => {
      emails.sentRecently.mockResolvedValue(true);
      await expect(service.resendVerification(7)).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
      });
      expect(emails.sendVerification).not.toHaveBeenCalled();
    });
  });

  it('verifies the email from its link, in one transaction', async () => {
    tokens.consume.mockResolvedValue(tokenFor(EmailTokenPurpose.VERIFY_EMAIL));
    await expect(service.verifyEmail('raw')).resolves.toBe(user);
    expect(em.transactional).toHaveBeenCalled();
    expect(tokens.consume).toHaveBeenCalledWith(em, 'raw', [
      EmailTokenPurpose.VERIFY_EMAIL,
    ]);
    expect(users.setVerifiedEmail).toHaveBeenCalledWith(
      em,
      user,
      'ada@example.com',
    );
  });

  describe('requestPasswordReset', () => {
    it('emails a known account', async () => {
      users.findByEmail.mockResolvedValue(user);
      await service.requestPasswordReset('Ada@Example.com');
      expect(emails.sendPasswordReset).toHaveBeenCalledWith(user);
    });

    it('quietly does nothing for an unknown email, or within the minute', async () => {
      users.findByEmail.mockResolvedValue(null);
      await expect(
        service.requestPasswordReset('nobody@example.com'),
      ).resolves.toBeUndefined();

      users.findByEmail.mockResolvedValue(user);
      emails.sentRecently.mockResolvedValue(true);
      await service.requestPasswordReset('ada@example.com');

      expect(emails.sendPasswordReset).not.toHaveBeenCalled();
    });
  });

  it('resets the password, verifies the email and signs out everywhere', async () => {
    tokens.consume.mockResolvedValue(
      tokenFor(EmailTokenPurpose.RESET_PASSWORD),
    );

    await service.resetPassword('raw', 'brand-new-pw');

    expect(tokens.consume).toHaveBeenCalledWith(em, 'raw', [
      EmailTokenPurpose.RESET_PASSWORD,
      EmailTokenPurpose.SET_PASSWORD,
    ]);
    expect(user.hashedPassword).toBe('new-hash');
    expect(users.setVerifiedEmail).toHaveBeenCalledWith(
      em,
      user,
      'ada@example.com',
    );
    expect(refreshTokens.revokeAllForUser).toHaveBeenCalledWith(7);
  });

  it("doesn't hash a password for a link that doesn't work", async () => {
    // Anyone can send these, and hashing takes the server's time from people signing in
    tokens.check.mockRejectedValueOnce(new BadRequestException());
    await expect(service.resetPassword('made-up', 'new-pw')).rejects.toThrow(
      BadRequestException,
    );
    expect(argon2.hash).not.toHaveBeenCalled();
  });

  describe('changePassword', () => {
    const me = { id: 7, email: 'ada@example.com', roles: [Role.STUDENT] };

    it('sets the new password, keeping the session it came from', async () => {
      vi.mocked(argon2.verify).mockResolvedValue(true);
      await service.changePassword(me, 'old-pw', 'brand-new-pw', 'refresh');
      expect(argon2.verify).toHaveBeenCalledWith('old-hash', 'old-pw');
      expect(users.updatePassword).toHaveBeenCalledWith(
        7,
        'brand-new-pw',
        me,
        'refresh',
      );
    });

    it('refuses a wrong current password', async () => {
      vi.mocked(argon2.verify).mockResolvedValue(false);
      await expect(
        service.changePassword(me, 'wrong', 'brand-new-pw'),
      ).rejects.toThrow(BadRequestException);
      expect(users.updatePassword).not.toHaveBeenCalled();
    });
  });

  describe('requestEmailChange', () => {
    it('checks the password, then emails both addresses', async () => {
      users.findByEmail.mockResolvedValue(null);
      await service.requestEmailChange(7, ' New@Example.com ', 'pw');
      expect(auth.validateUser).toHaveBeenCalledWith('ada@example.com', 'pw');
      expect(emails.sendEmailChange).toHaveBeenCalledWith(
        user,
        'new@example.com',
      );
    });

    it('refuses a wrong password', async () => {
      auth.validateUser.mockRejectedValueOnce(new UnauthorizedException());
      await expect(
        service.requestEmailChange(7, 'new@example.com', 'wrong'),
      ).rejects.toThrow(UnauthorizedException);
      expect(emails.sendEmailChange).not.toHaveBeenCalled();
    });

    it("refuses the user's own email or one another account has", async () => {
      await expect(
        service.requestEmailChange(7, 'ADA@example.com', 'pw'),
      ).rejects.toThrow(ConflictException);

      users.findByEmail.mockResolvedValue(Object.assign(new User(), { id: 8 }));
      await expect(
        service.requestEmailChange(7, 'taken@example.com', 'pw'),
      ).rejects.toThrow(ConflictException);
      expect(emails.sendEmailChange).not.toHaveBeenCalled();
    });
  });

  it('moves the account to the confirmed email', async () => {
    user.emailVerifiedAt = new Date(0);
    tokens.consume.mockResolvedValue(
      tokenFor(EmailTokenPurpose.CHANGE_EMAIL, 'new@example.com'),
    );

    await service.confirmEmailChange('raw');

    // Verified again by the link, not carried over from the old address
    expect(user.emailVerifiedAt).toBeNull();
    expect(users.setVerifiedEmail).toHaveBeenCalledWith(
      em,
      user,
      'new@example.com',
    );
  });
});
