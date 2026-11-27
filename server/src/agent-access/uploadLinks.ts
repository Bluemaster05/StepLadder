import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

/**
 * One-time upload links an agent sends a file to with curl, so big or binary files (a
 * zipped grader, a sample) never pass through the model. A link is a signed description
 * of the upload; using it once is recorded in Redis (see UploadLinksService).
 */

export const UPLOAD_LINK_TTL_MS = 10 * 60 * 1000;

export type UploadLinkKind = 'grader' | 'sample';
export type UploadSampleKind = 'ZIP' | 'FILE';

export interface UploadLink {
  labId: number;
  userId: number;
  kind: UploadLinkKind;
  /** Samples: the new sample's name, kind and expected score. */
  sampleName?: string;
  sampleKind?: UploadSampleKind;
  expectedScore?: number | null;
  /** The token's name, recorded on what the upload makes. */
  agentName: string;
  /** The token's id, to show the upload in the lab's agent activity. */
  tokenId?: number;
  /** Random, so each link is used once. */
  nonce: string;
  /** Expiry, ms since the epoch. */
  exp: number;
}

function key(): Buffer {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set');
  return createHmac('sha256', secret)
    .update('stepladder-agent-upload')
    .digest();
}

function sign(payload: string): string {
  return createHmac('sha256', key()).update(payload).digest('base64url');
}

export function createUploadCode(
  link: Omit<UploadLink, 'nonce' | 'exp'>,
  now = Date.now(),
): { code: string; link: UploadLink } {
  const full: UploadLink = {
    ...link,
    nonce: randomBytes(12).toString('base64url'),
    exp: now + UPLOAD_LINK_TTL_MS,
  };
  const payload = Buffer.from(JSON.stringify(full)).toString('base64url');
  return { code: `${payload}.${sign(payload)}`, link: full };
}

function isUploadLink(value: unknown): value is UploadLink {
  return (
    typeof value === 'object' &&
    value !== null &&
    'labId' in value &&
    typeof value.labId === 'number' &&
    'userId' in value &&
    typeof value.userId === 'number' &&
    'kind' in value &&
    (value.kind === 'grader' || value.kind === 'sample') &&
    'agentName' in value &&
    typeof value.agentName === 'string' &&
    'nonce' in value &&
    typeof value.nonce === 'string' &&
    'exp' in value &&
    typeof value.exp === 'number'
  );
}

/** The link a code describes, or why it can't be used. Doesn't check it was used before. */
export function readUploadCode(
  code: string,
  now = Date.now(),
): { link: UploadLink } | { error: string } {
  const [payload, signature, extra] = code.split('.');
  if (!payload || !signature || extra !== undefined) {
    return { error: 'This upload link is not valid' };
  }
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { error: 'This upload link is not valid' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return { error: 'This upload link is not valid' };
  }
  if (!isUploadLink(parsed)) return { error: 'This upload link is not valid' };
  if (parsed.exp <= now) {
    return { error: 'This upload link has expired; ask for a new one' };
  }
  return { link: parsed };
}
