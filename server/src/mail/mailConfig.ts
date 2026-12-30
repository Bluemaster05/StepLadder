import type { SendMailOptions } from 'nodemailer';
import nodemailer from 'nodemailer';
import { GraphTransport, type GraphSettings } from './graphTransport';

/**
 * Where outgoing email goes, as set on the admin Email page (MailSettings in the database,
 * read by MailSettingsService):
 *
 * - No host: nothing is sent. Each email is written to the log instead, so the app works
 *   without a mail server (and tests never send real mail).
 * - A host: email goes to that SMTP server. In development that is Mailpit
 *   (docker-compose), whose inbox is at http://localhost:8025. In production it is the
 *   provider's SMTP server (Resend, Postmark, Microsoft 365, ...).
 * - Microsoft Graph (`graph` is set): email goes through the school's Microsoft 365, and
 *   the SMTP fields aren't used.
 */
export interface MailTransportSettings {
  graph: GraphSettings | null;
  host: string | null;
  port: number;
  /** true for implicit TLS (usually port 465). Port 587 upgrades with STARTTLS instead. */
  secure: boolean;
  user: string | null;
  pass: string | null;
  /** The From header, e.g. "StepLadder <noreply@labs.example.edu>" */
  from: string;
  /** IANA time zone for times in emails */
  timeZone: string;
}

/** What the app needs of a Nodemailer transport, whichever way it sends */
export interface MailTransport {
  sendMail(message: SendMailOptions): Promise<unknown>;
  close(): void;
}

/** The connection to the mail server, or null when there is no host and email is only logged. */
export function createMailTransport(
  settings: MailTransportSettings,
): MailTransport | null {
  if (settings.graph) {
    return nodemailer.createTransport(new GraphTransport(settings.graph));
  }
  if (!settings.host) {
    return null;
  }
  return nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    // STARTTLS is optional otherwise, and anyone on the way to the server could take the
    // offer out of its greeting to read the password and every link sent
    requireTLS: !!(settings.user && settings.pass),
    auth:
      settings.user && settings.pass
        ? { user: settings.user, pass: settings.pass }
        : undefined,
    // Fail a test or a queued send in seconds rather than minutes when the server is unreachable
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
  });
}

/**
 * The site's public URL, which links in emails point to. PUBLIC_APP_URL, else the first
 * CORS_ORIGIN, else the Next.js dev server. No trailing slash.
 */
export function getAppUrl(env = process.env): string {
  const url =
    env.PUBLIC_APP_URL?.trim() ||
    env.CORS_ORIGIN?.split(',')[0]?.trim() ||
    'http://localhost:3000';
  return url.replace(/\/+$/, '');
}

/** An absolute link into the site, e.g. appLink('/reset-password', { token }). */
export function appLink(
  path: string,
  query: Record<string, string> = {},
  env = process.env,
): string {
  // Relative to the site's URL, so a site served under a path (example.edu/labs) keeps it
  const url = new URL(path.replace(/^\/+/, ''), `${getAppUrl(env)}/`);
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

/** The server's own time zone, used when the Email page doesn't set one. */
export function serverTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Whether `zone` is an IANA time zone name the server knows, e.g. America/New_York. */
export function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
