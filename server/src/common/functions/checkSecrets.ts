import { createHash } from 'crypto';

const MIN_LENGTH = 32;

/**
 * The start of the SHA-256 of each value that was in .env.example or .env.test, which anyone
 * can read on GitHub. With the JWT one, anyone could sign in as any user.
 */
const PUBLISHED = new Set(['0cef2d56fdf79103', '762f0cb3a02594b6']);

function problemWith(value: string | undefined): string | null {
  if (!value) return 'is not set';
  if (
    PUBLISHED.has(createHash('sha256').update(value).digest('hex').slice(0, 16))
  )
    return 'is the example value, which is public';
  if (value.length < MIN_LENGTH) {
    return `is shorter than ${MIN_LENGTH} characters`;
  }
  return null;
}

/** Stops a production server from starting with secrets that others know or could guess. */
export function checkSecrets(env = process.env): void {
  if (env.NODE_ENV !== 'production') return;
  for (const name of ['JWT_SECRET', 'CSRF_SECRET']) {
    const problem = problemWith(env[name]);
    if (problem) {
      throw new Error(
        `${name} ${problem}. Make a new one with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`,
      );
    }
  }
  if (env.JWT_SECRET === env.CSRF_SECRET) {
    throw new Error('JWT_SECRET and CSRF_SECRET must be different values.');
  }
}
