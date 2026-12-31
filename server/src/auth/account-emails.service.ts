import { Injectable } from '@nestjs/common';
import { MailService } from '../mail/mail.service';
import { appLink } from '../mail/mailConfig';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { inAppMessages, type InAppText } from '../notifications/inAppMessages';
import { NotificationType } from '../notifications/notificationTypes';
import { EmailTokensService } from './email-tokens.service';
import { EmailTokenPurpose } from './entities/email-token.entity';
import { User } from '../users/entities/user.entity';
import { hasRole, Role } from '../users/enums/role.enum';

/** "teacher", "platform admin", ...: how the set-password email names the account */
function roleLabel(user: Pick<User, 'roles'>): string {
  if (hasRole(user, Role.TEACHER) && hasRole(user, Role.PLATFORM_ADMIN)) {
    return 'teacher and platform admin';
  }
  if (hasRole(user, Role.PLATFORM_VIEWER)) {
    return hasRole(user, Role.TEACHER)
      ? 'teacher and platform viewer'
      : 'student and platform viewer';
  }
  if (hasRole(user, Role.TEACHER)) return 'teacher';
  if (hasRole(user, Role.PLATFORM_ADMIN)) return 'platform admin';
  return 'student';
}

/**
 * The emails about a person's account: verify email, reset or set a password, change
 * email, and course invites. Each makes its one-time link (EmailTokensService) and queues
 * the email (MailService). The ones someone else could have asked for are also shown in the
 * app, without the link: opening it from the inbox is what proves the address is theirs.
 */
@Injectable()
export class AccountEmailsService {
  constructor(
    private readonly mail: MailService,
    private readonly emailTokens: EmailTokensService,
    private readonly inApp: InAppNotificationsService,
  ) {}

  private async notifyInApp(user: User, text: InAppText): Promise<void> {
    await this.inApp.tryDeliver(NotificationType.ACCOUNT_SECURITY, [
      { ...text, userId: user.id, link: '/settings' },
    ]);
  }

  async sendVerification(user: User): Promise<void> {
    const token = await this.emailTokens.create(
      user,
      EmailTokenPurpose.VERIFY_EMAIL,
    );
    await this.mail.send({
      template: 'verify-email',
      to: user.email,
      data: {
        firstName: user.firstName,
        link: appLink('/verify-email', { token }),
      },
    });
  }

  async sendPasswordReset(user: User): Promise<void> {
    const token = await this.emailTokens.create(
      user,
      EmailTokenPurpose.RESET_PASSWORD,
    );
    await this.mail.send({
      template: 'reset-password',
      to: user.email,
      data: {
        firstName: user.firstName,
        link: appLink('/reset-password', { token }),
      },
    });
    await this.notifyInApp(user, inAppMessages.passwordResetRequested());
  }

  /** For an account an admin made without a password. */
  async sendSetPassword(user: User, invitedBy: string | null): Promise<void> {
    const token = await this.emailTokens.create(
      user,
      EmailTokenPurpose.SET_PASSWORD,
    );
    await this.mail.send({
      template: 'set-password',
      to: user.email,
      data: {
        firstName: user.firstName,
        link: appLink('/reset-password', { token, welcome: '1' }),
        invitedBy,
        roleLabel: roleLabel(user),
      },
    });
  }

  /**
   * Asks `newEmail` to confirm the change, and tells the current address it was asked for,
   * in case someone else is signed in to the account.
   */
  async sendEmailChange(user: User, newEmail: string): Promise<void> {
    const token = await this.emailTokens.create(
      user,
      EmailTokenPurpose.CHANGE_EMAIL,
      { newEmail },
    );
    await this.mail.sendMany([
      {
        template: 'confirm-email-change',
        to: newEmail,
        data: {
          firstName: user.firstName,
          newEmail,
          link: appLink('/confirm-email', { token }),
        },
      },
      {
        template: 'email-change-requested',
        to: user.email,
        data: { firstName: user.firstName, newEmail },
      },
    ]);
    await this.notifyInApp(user, inAppMessages.emailChangeRequested(newEmail));
  }

  /** Tells each email it was invited to the course, with a link to make an account. */
  async sendCourseInvites(
    emails: string[],
    courseTitle: string,
    invitedBy: string | null,
  ): Promise<void> {
    await this.mail.sendMany(
      emails.map((email) => ({
        template: 'course-invite' as const,
        to: email,
        data: {
          courseTitle,
          invitedBy,
          link: appLink('/register', { email }),
        },
      })),
    );
  }

  /** Stops every unused link that would let someone into the account. */
  cancelAccessLinks(userId: number): Promise<void> {
    return this.emailTokens.cancelAccessLinks(userId);
  }

  /** Whether a link of this kind went to the user in the last minute. */
  sentRecently(user: User, purpose: EmailTokenPurpose): Promise<boolean> {
    return this.emailTokens.sentRecently(user.id, purpose);
  }
}
