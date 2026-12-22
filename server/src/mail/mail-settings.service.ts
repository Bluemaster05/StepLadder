import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import {
  MAIL_SETTINGS_ID,
  MailSettings,
} from './entities/mail-settings.entity';
import {
  createMailTransport,
  getAppUrl,
  isTimeZone,
  serverTimeZone,
  type SmtpSettings,
} from './mailConfig';
import { decryptMailSecret, encryptMailSecret } from './mailSecret';
import { renderEmail } from './templates';
import { emailCatalog } from './templates/catalog';
import {
  EmailTemplatePreviewDto,
  MailSettingsDto,
  UpdateMailSettingsDto,
} from './dto/mail-settings.dto';
import { User } from '../users/entities/user.entity';
import { JwtPayload } from '../common/types/JwtPayload.interface';

/** The mail server settings from the admin Email page, and what that page shows. */
@Injectable()
export class MailSettingsService {
  constructor(private readonly em: EntityManager) {}

  /** The settings row, made with the defaults (no host: email only logged) the first time. */
  private async row(em: EntityManager): Promise<MailSettings> {
    const existing = await em.findOne(MailSettings, { id: MAIL_SETTINGS_ID });
    if (existing) return existing;
    await em.upsert(
      MailSettings,
      { id: MAIL_SETTINGS_ID, updatedAt: new Date() },
      { onConflictAction: 'ignore' },
    );
    return await em.findOneOrFail(MailSettings, { id: MAIL_SETTINGS_ID });
  }

  /** What EmailWorker sends with. Reads its own copy, so a save shows up on the next email. */
  async resolve(): Promise<SmtpSettings> {
    const settings = await this.row(this.em.fork());
    return {
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      user: settings.username,
      pass: settings.passwordEncrypted
        ? decryptMailSecret(settings.passwordEncrypted)
        : null,
      from: settings.fromAddress,
      timeZone: settings.timeZone ?? serverTimeZone(),
    };
  }

  async get(): Promise<MailSettingsDto> {
    return this.toDto(await this.row(this.em.fork()));
  }

  async update(dto: UpdateMailSettingsDto): Promise<MailSettingsDto> {
    const timeZone = dto.timeZone.trim();
    if (timeZone && !isTimeZone(timeZone)) {
      throw new BadRequestException(
        `"${timeZone}" is not a time zone. Use a name like America/New_York.`,
      );
    }
    const fromAddress = dto.fromAddress.trim();
    if (!/[^\s@<]+@[^\s@>]+/.test(fromAddress)) {
      throw new BadRequestException(
        'From needs an email address, e.g. StepLadder <noreply@example.edu>.',
      );
    }

    const em = this.em.fork();
    const settings = await this.row(em);
    settings.host = dto.host.trim() || null;
    settings.port = dto.port;
    settings.secure = dto.secure;
    settings.username = dto.username.trim() || null;
    settings.fromAddress = fromAddress;
    settings.timeZone = timeZone || null;
    if (dto.password !== undefined) {
      settings.passwordEncrypted = dto.password
        ? encryptMailSecret(dto.password)
        : null;
    }
    await em.flush();
    return this.toDto(settings);
  }

  /**
   * Sends a test email right away, without the queue, so the admin sees whether it worked
   * and, if not, the mail server's own error.
   */
  async sendTest(to: string, admin: JwtPayload): Promise<string> {
    const settings = await this.resolve();
    const transport = createMailTransport(settings);
    if (!transport) {
      throw new BadRequestException(
        'Save a mail server first. Without one, emails are only written to the log.',
      );
    }
    const sender = await this.em.fork().findOne(User, { id: admin.id });
    const { subject, html, text } = await renderEmail(
      {
        template: 'test-email',
        to,
        data: { sentBy: sender?.fullName ?? null },
      },
      { timeZone: settings.timeZone },
    );
    try {
      await transport.sendMail({
        from: settings.from,
        to,
        subject,
        html,
        text,
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new BadRequestException(`The mail server refused it: ${reason}`);
    } finally {
      transport.close();
    }
    return `Sent to ${to}. Check that inbox (and its spam folder).`;
  }

  /** Every email the app sends, rendered with sample data, in the saved time zone. */
  async previews(): Promise<EmailTemplatePreviewDto[]> {
    const { timeZone } = await this.resolve();
    return await Promise.all(
      emailCatalog().map(async (info) => {
        const { subject, html, text } = await renderEmail(info.sample, {
          timeZone,
        });
        return {
          template: info.template,
          name: info.name,
          group: info.group,
          sentTo: info.sentTo,
          sentWhen: info.sentWhen,
          canTurnOff: info.canTurnOff,
          subject,
          html,
          text,
        };
      }),
    );
  }

  private toDto(settings: MailSettings): MailSettingsDto {
    const stored = settings.passwordEncrypted;
    return {
      host: settings.host ?? '',
      port: settings.port,
      secure: settings.secure,
      username: settings.username ?? '',
      passwordSet: !!stored,
      passwordUnreadable: !!stored && decryptMailSecret(stored) === null,
      fromAddress: settings.fromAddress,
      timeZone: settings.timeZone ?? '',
      serverTimeZone: serverTimeZone(),
      appUrl: getAppUrl(),
      updatedAt: settings.updatedAt,
    };
  }
}
