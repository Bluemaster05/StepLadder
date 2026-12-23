import {
  sandboxAddress,
  sandboxBindAddress,
  signTicket,
  TICKET_TTL_MS,
  verifyTicket,
} from './sandboxTicket';

describe('sandbox addresses', () => {
  beforeEach(() => {
    vi.stubEnv('SANDBOX_HOST', '');
    vi.stubEnv('SANDBOX_BIND_HOST', '');
    vi.stubEnv('SANDBOX_PORT', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('listens on localhost by default', () => {
    expect(sandboxBindAddress()).toEqual({ host: '127.0.0.1', port: 4300 });
  });

  it('listens where the API connects unless told otherwise', () => {
    vi.stubEnv('SANDBOX_HOST', '10.0.0.5');
    expect(sandboxBindAddress().host).toBe('10.0.0.5');
    vi.stubEnv('SANDBOX_BIND_HOST', '0.0.0.0');
    expect(sandboxBindAddress().host).toBe('0.0.0.0');
    expect(sandboxAddress().host).toBe('10.0.0.5');
  });
});

describe('sandbox tickets', () => {
  const now = 1_800_000_000_000;

  beforeEach(() => {
    vi.stubEnv('SANDBOX_SECRET', '');
    vi.stubEnv('JWT_SECRET', 'jwt-secret');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('verifies a ticket for its session until it expires', () => {
    const ticket = signTicket(7, 42, now);
    expect(verifyTicket(ticket, 7, now + 1000)).toEqual({
      sessionId: 7,
      userId: 42,
      exp: now + TICKET_TTL_MS,
    });
    expect(verifyTicket(ticket, 7, now + TICKET_TTL_MS + 1)).toBeNull();
  });

  it("refuses another session's ticket", () => {
    expect(verifyTicket(signTicket(7, 42, now), 8, now)).toBeNull();
  });

  it('refuses a tampered or missing ticket', () => {
    const [, signature] = signTicket(7, 42, now).split('.');
    const forged = Buffer.from(
      JSON.stringify({ sessionId: 7, userId: 1, exp: now + 1e9 }),
    ).toString('base64url');
    expect(verifyTicket(`${forged}.${signature}`, 7, now)).toBeNull();
    expect(verifyTicket('nonsense', 7, now)).toBeNull();
    expect(verifyTicket(undefined, 7, now)).toBeNull();
  });

  it('uses SANDBOX_SECRET over JWT_SECRET when set', () => {
    const fromJwt = signTicket(7, 42, now);
    vi.stubEnv('SANDBOX_SECRET', 'own-secret');
    expect(verifyTicket(fromJwt, 7, now)).toBeNull();
    expect(verifyTicket(signTicket(7, 42, now), 7, now)).not.toBeNull();
  });
});
