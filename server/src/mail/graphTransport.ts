import type { Transport } from 'nodemailer';

export interface GraphSettings {
  /** The Entra tenant: its id or a domain, e.g. school.edu */
  tenantId: string;
  clientId: string;
  /** null when none is saved or it can't be read */
  clientSecret: string | null;
}

const REQUEST_TIMEOUT_MS = 20_000;
// Get a new token this long before the old one runs out
const TOKEN_MARGIN_MS = 5 * 60_000;

interface GraphReply {
  access_token?: string;
  expires_in?: number;
  /** The token endpoint's reason */
  error_description?: string;
  /** Graph's reason (the token endpoint sends a string here) */
  error?: string | { code?: string; message?: string };
}

/** What Microsoft said went wrong, for the test email and the log. */
async function failure(what: string, res: Response): Promise<Error> {
  let reason = '';
  try {
    const reply = (await res.json()) as GraphReply;
    if (reply.error_description) {
      // The lines after the first are trace ids
      reason = reply.error_description.split(/\r?\n/)[0];
    } else if (typeof reply.error === 'object') {
      reason = [reply.error.code, reply.error.message]
        .filter(Boolean)
        .join(': ');
    }
  } catch {
    // Not JSON; the status is all there is
  }
  return new Error(`${what} (${res.status})${reason ? `: ${reason}` : ''}`);
}

/**
 * A Nodemailer transport that sends through Microsoft Graph instead of SMTP, signing in as
 * an app registration (client credentials) with the Mail.Send application permission. It
 * sends from the From address's mailbox. Nodemailer still builds the message, so it keeps
 * its HTML and plain-text versions.
 */
export class GraphTransport implements Transport<void> {
  readonly name = 'MicrosoftGraph';
  readonly version = '1';
  private token: { value: string; expiresAt: number } | null = null;

  constructor(private readonly settings: GraphSettings) {}

  send: Transport<void>['send'] = (mail, callback) => {
    const from = mail.message.getEnvelope().from;
    mail.message
      .build()
      .then((mime) => this.deliver(from || null, mime))
      .then(
        () => callback(null, undefined),
        (err: unknown) =>
          callback(
            err instanceof Error ? err : new Error(String(err)),
            undefined,
          ),
      );
  };

  private async deliver(mailbox: string | null, mime: Buffer): Promise<void> {
    if (!mailbox) throw new Error('From address is missing');
    const res = await fetch(
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailbox)}/sendMail`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${await this.accessToken()}`,
          // How Graph takes a whole MIME message
          'Content-Type': 'text/plain',
        },
        body: mime.toString('base64'),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!res.ok) {
      // It may have been revoked, so the retry signs in again
      if (res.status === 401) this.token = null;
      throw await failure('Microsoft Graph send failed', res);
    }
  }

  private async accessToken(): Promise<string> {
    if (this.token && Date.now() < this.token.expiresAt) {
      return this.token.value;
    }
    const { tenantId, clientId, clientSecret } = this.settings;
    if (!clientSecret) {
      throw new Error('Microsoft client secret is missing or unreadable');
    }
    const res = await fetch(
      `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`,
      {
        method: 'POST',
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          scope: 'https://graph.microsoft.com/.default',
          grant_type: 'client_credentials',
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!res.ok) throw await failure('Microsoft sign-in failed', res);
    const reply = (await res.json()) as GraphReply;
    if (!reply.access_token) {
      throw new Error('Microsoft sign-in returned no access token');
    }
    this.token = {
      value: reply.access_token,
      expiresAt: Date.now() + (reply.expires_in ?? 0) * 1000 - TOKEN_MARGIN_MS,
    };
    return this.token.value;
  }
}
