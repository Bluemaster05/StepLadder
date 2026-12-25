import { Opt } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { MailProvider } from '../mailProvider.enum';

export const MAIL_SETTINGS_ID = 1;

/**
 * How the app sends email, set by platform admins on the Email page. A single row (id 1).
 * With SMTP and no host, nothing is sent: emails are written to the log instead.
 */
@Entity()
export class MailSettings {
  @PrimaryKey({ autoincrement: false })
  id!: number;

  @Enum({ items: () => MailProvider, default: MailProvider.SMTP })
  provider: MailProvider & Opt = MailProvider.SMTP;

  /** The SMTP server, e.g. smtp.resend.com. Null: email is only logged */
  @Property({ type: 'string', length: 255, nullable: true })
  host: (string & Opt) | null = null;

  @Property({ type: 'integer', default: 587 })
  port: number & Opt = 587;

  /** TLS from the start (usually port 465). Otherwise STARTTLS is used when offered */
  @Property({ type: 'boolean', default: false })
  secure: boolean & Opt = false;

  @Property({ type: 'string', length: 255, nullable: true })
  username: (string & Opt) | null = null;

  /**
   * The SMTP password, encrypted with a key from JWT_SECRET (see mailSecret.ts). Never
   * sent to the browser. Changing JWT_SECRET means entering it again.
   */
  @Property({ type: 'text', nullable: true, hidden: true })
  passwordEncrypted: (string & Opt) | null = null;

  /** Microsoft Graph: the Entra tenant (id or domain) and the app registration's client id */
  @Property({ type: 'string', length: 255, nullable: true })
  graphTenantId: (string & Opt) | null = null;

  @Property({ type: 'string', length: 255, nullable: true })
  graphClientId: (string & Opt) | null = null;

  /** The app registration's client secret, encrypted like the SMTP password */
  @Property({ type: 'text', nullable: true, hidden: true })
  graphClientSecretEncrypted: (string & Opt) | null = null;

  /** The From header, e.g. "StepLadder <noreply@labs.example.edu>" */
  @Property({ length: 255, default: 'StepLadder <noreply@localhost>' })
  fromAddress: string & Opt = 'StepLadder <noreply@localhost>';

  /** IANA zone for times in emails and which day a daily email belongs to. Null: the server's */
  @Property({ type: 'string', length: 64, nullable: true })
  timeZone: (string & Opt) | null = null;

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date & Opt = new Date();
}
