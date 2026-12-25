import type { EmailTemplatePreviewDto, MailSettingsDto } from '@/lib/api/admin-email.api';

export type { EmailTemplatePreviewDto, MailSettingsDto };

/** The mail server form (see useAdminEmailPage) */
export interface MailServerFormState {
  provider: MailSettingsDto['provider'];
  setProvider: (value: MailSettingsDto['provider']) => void;
  graphTenantId: string;
  setGraphTenantId: (value: string) => void;
  graphClientId: string;
  setGraphClientId: (value: string) => void;
  /** A new client secret. Empty keeps the saved one */
  graphClientSecret: string;
  setGraphClientSecret: (value: string) => void;
  graphClientSecretSet: boolean;
  /** Saved, but can't be read since JWT_SECRET changed */
  graphClientSecretUnreadable: boolean;
  host: string;
  setHost: (value: string) => void;
  /** As typed; sent as a number */
  port: string;
  setPort: (value: string) => void;
  secure: boolean;
  setSecure: (value: boolean) => void;
  username: string;
  setUsername: (value: string) => void;
  /** A new password. Empty keeps the saved one */
  password: string;
  setPassword: (value: string) => void;
  passwordSet: boolean;
  /** Saved, but can't be read since JWT_SECRET changed */
  passwordUnreadable: boolean;
  removePassword: boolean;
  setRemovePassword: (value: boolean) => void;
  fromAddress: string;
  setFromAddress: (value: string) => void;
  /** Empty: the server's zone */
  timeZone: string;
  setTimeZone: (value: string) => void;
  serverTimeZone: string;
  saving: boolean;
  saveError: string | null;
  onSave: () => void;
}

export interface TestEmailState {
  to: string;
  setTo: (value: string) => void;
  sending: boolean;
  result: { ok: boolean; message: string } | null;
  onSend: () => void;
}

export const EMAIL_GROUPS: EmailTemplatePreviewDto['group'][] = ['Account', 'Notifications', 'Admin'];
