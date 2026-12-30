import nodemailer from 'nodemailer';
import {
  appLink,
  createMailTransport,
  getAppUrl,
  isTimeZone,
  serverTimeZone,
  type MailTransportSettings,
} from './mailConfig';

const settings = (
  overrides: Partial<MailTransportSettings> = {},
): MailTransportSettings => ({
  graph: null,
  host: null,
  port: 587,
  secure: false,
  user: null,
  pass: null,
  from: 'StepLadder <noreply@localhost>',
  timeZone: 'UTC',
  ...overrides,
});

describe('createMailTransport', () => {
  it('logs instead of sending when there is no host', () => {
    expect(createMailTransport(settings())).toBeNull();
  });

  it('makes a transport when there is a host', () => {
    const transport = createMailTransport(
      settings({ host: '127.0.0.1', port: 1025, user: 'u', pass: 'p' }),
    );
    expect(transport).not.toBeNull();
    transport?.close();
  });

  it('never sends a password without encryption', () => {
    const createTransport = vi.spyOn(nodemailer, 'createTransport');
    const requireTLS = (over: Partial<MailTransportSettings>) => {
      createMailTransport(settings({ host: 'smtp', ...over }))?.close();
      return createTransport.mock.lastCall?.[0];
    };
    expect(requireTLS({ user: 'u', pass: 'p' })).toMatchObject({
      requireTLS: true,
    });
    // Mailpit in development has neither
    expect(requireTLS({})).toMatchObject({ requireTLS: false });
    createTransport.mockRestore();
  });
});

describe('appLink', () => {
  it('uses PUBLIC_APP_URL, then the first CORS origin, then the dev server', () => {
    expect(getAppUrl({ PUBLIC_APP_URL: 'https://labs.example.edu/' })).toBe(
      'https://labs.example.edu',
    );
    expect(getAppUrl({ CORS_ORIGIN: 'https://a.edu,https://b.edu' })).toBe(
      'https://a.edu',
    );
    expect(getAppUrl({})).toBe('http://localhost:3000');
  });

  it('adds the query, encoded', () => {
    expect(
      appLink(
        '/register',
        { email: 'a+b@x.edu' },
        { PUBLIC_APP_URL: 'https://s.edu' },
      ),
    ).toBe('https://s.edu/register?email=a%2Bb%40x.edu');
  });

  it('keeps a path the site is served under', () => {
    expect(
      appLink('/settings', {}, { PUBLIC_APP_URL: 'https://s.edu/labs' }),
    ).toBe('https://s.edu/labs/settings');
  });
});

describe('time zones', () => {
  it('knows IANA names and refuses others', () => {
    expect(isTimeZone('America/New_York')).toBe(true);
    expect(isTimeZone('Not/A_Zone')).toBe(false);
  });

  it("reports the server's zone", () => {
    expect(isTimeZone(serverTimeZone())).toBe(true);
  });
});
