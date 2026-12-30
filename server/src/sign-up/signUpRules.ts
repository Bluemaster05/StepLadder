import { isFQDN } from 'class-validator';
import { normalizeEmail } from '../common/functions/normalizeEmail';

/**
 * Whether sign-up is limited to the allowed domains and an email has to be verified before
 * signing in. Only in production, so accounts are quick to make while developing.
 */
export function signUpRulesEnforced(env = process.env): boolean {
  return env.NODE_ENV === 'production';
}

/** " @Example.EDU" → "example.edu", or null when it isn't a domain. */
export function normalizeDomain(value: string): string | null {
  const domain = value.trim().toLowerCase().replace(/^@/, '');
  return isFQDN(domain) ? domain : null;
}

/** The part of an email after its last "@". */
export function domainOf(email: string): string {
  const address = normalizeEmail(email);
  return address.slice(address.lastIndexOf('@') + 1);
}
