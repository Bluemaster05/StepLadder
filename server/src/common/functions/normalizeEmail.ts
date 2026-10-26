/**
 * Emails are stored trimmed and lowercased, so an address matches however it was typed
 * (and however a sign-in provider capitalizes it).
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
