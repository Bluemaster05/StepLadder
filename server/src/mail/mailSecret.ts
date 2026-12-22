import * as crypto from 'crypto';

/**
 * Encrypts the SMTP password stored in the database, so someone who reads a backup or the
 * table doesn't get it. The key comes from JWT_SECRET, which lives only in the server's
 * environment.
 */
function key(): Buffer {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set');
  return crypto.createHash('sha256').update(`mail-settings:${secret}`).digest();
}

/** "iv.tag.ciphertext", each base64url (AES-256-GCM) */
export function encryptMailSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data]
    .map((part) => part.toString('base64url'))
    .join('.');
}

/** The password, or null when it can't be read (e.g. JWT_SECRET changed since it was saved). */
export function decryptMailSecret(stored: string): string | null {
  try {
    const [iv, tag, data] = stored
      .split('.')
      .map((part) => Buffer.from(part, 'base64url'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString(
      'utf8',
    );
  } catch {
    return null;
  }
}
