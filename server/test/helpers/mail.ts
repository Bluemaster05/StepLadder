import { INestApplication } from '@nestjs/common';
import { MailService } from '../../src/mail/mail.service';
import type { EmailMessage, EmailTemplate } from '../../src/mail/emailMessage';

export interface CapturedMail {
  /** Every email the app asked to send since the capture started, oldest first */
  sent: EmailMessage[];
  /** The newest email of this template, to this address if given */
  last: (template: EmailTemplate, to?: string) => EmailMessage;
  /** The `token` query parameter of the newest email's link */
  tokenFrom: (template: EmailTemplate, to?: string) => string;
  clear: () => void;
  restore: () => void;
}

/**
 * Records the emails the app sends instead of queuing them, so a test can check them
 * and follow their links.
 */
export function captureMail(app: INestApplication): CapturedMail {
  const mail = app.get(MailService);
  const sent: EmailMessage[] = [];
  const send = vi.spyOn(mail, 'send').mockImplementation((message) => {
    sent.push(message);
    return Promise.resolve(true);
  });
  const sendMany = vi.spyOn(mail, 'sendMany').mockImplementation((messages) => {
    sent.push(...messages);
    return Promise.resolve(messages.length);
  });

  const last = (template: EmailTemplate, to?: string) => {
    const match = sent
      .filter((m) => m.template === template && (!to || m.to === to))
      .at(-1);
    if (!match) {
      throw new Error(
        `No ${template} email${to ? ` to ${to}` : ''} was sent. Sent: ${sent.map((m) => `${m.template} to ${m.to}`).join(', ') || 'none'}`,
      );
    }
    return match;
  };

  return {
    sent,
    last,
    tokenFrom: (template, to) => {
      const { data } = last(template, to);
      if (!('link' in data)) throw new Error(`${template} has no link`);
      const token = new URL(data.link).searchParams.get('token');
      if (!token) throw new Error(`${template}'s link has no token`);
      return token;
    },
    clear: () => {
      sent.length = 0;
    },
    restore: () => {
      send.mockRestore();
      sendMany.mockRestore();
    },
  };
}
