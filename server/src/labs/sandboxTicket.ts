import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Short-lived tickets the API hands the sandbox process with every call, so only the API
 * (which checked the teacher owns the session) can drive a session. Signed with
 * SANDBOX_SECRET, or a key derived from JWT_SECRET when that isn't set.
 */
export interface SandboxTicket {
  sessionId: number;
  userId: number;
  /** Expiry, ms since the epoch. */
  exp: number;
}

export const TICKET_TTL_MS = 30_000;

/** The header session actions carry their ticket in. */
export const TICKET_HEADER = 'x-sandbox-ticket';

/** Where the API reaches the sandbox's internal server. */
export function sandboxAddress() {
  return {
    host: process.env.SANDBOX_HOST || '127.0.0.1',
    port: Number(process.env.SANDBOX_PORT) || 4300,
  };
}

/**
 * Where the sandbox's internal server listens. The same address the API uses, unless they
 * run in separate containers: there the API calls it by name and it listens on 0.0.0.0.
 */
export function sandboxBindAddress() {
  const { host, port } = sandboxAddress();
  return { host: process.env.SANDBOX_BIND_HOST || host, port };
}

function key(): Buffer {
  const own = process.env.SANDBOX_SECRET;
  if (own) return Buffer.from(own);
  const jwt = process.env.JWT_SECRET;
  if (!jwt) {
    throw new Error('Set SANDBOX_SECRET (or JWT_SECRET) for playground shells');
  }
  return createHmac('sha256', jwt).update('stepladder-sandbox-ticket').digest();
}

function sign(payload: string): string {
  return createHmac('sha256', key()).update(payload).digest('base64url');
}

export function signTicket(
  sessionId: number,
  userId: number,
  now = Date.now(),
): string {
  const body: SandboxTicket = { sessionId, userId, exp: now + TICKET_TTL_MS };
  const payload = Buffer.from(JSON.stringify(body)).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

/** The ticket's contents, when it is genuine, unexpired and for this session. */
export function verifyTicket(
  ticket: string | undefined | null,
  sessionId: number,
  now = Date.now(),
): SandboxTicket | null {
  if (!ticket) return null;
  const [payload, signature] = ticket.split('.');
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return null;
  }
  let body: unknown;
  try {
    body = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    !('sessionId' in body) ||
    !('userId' in body) ||
    !('exp' in body) ||
    typeof body.sessionId !== 'number' ||
    typeof body.userId !== 'number' ||
    typeof body.exp !== 'number'
  ) {
    return null;
  }
  if (body.sessionId !== sessionId || body.exp < now) return null;
  return { sessionId: body.sessionId, userId: body.userId, exp: body.exp };
}
