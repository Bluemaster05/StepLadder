import type { ReactElement } from 'react';

/** A template's output before rendering: the subject line and the React email. */
export interface EmailContent {
  subject: string;
  element: ReactElement;
}

/** What every template may use besides its own data */
export interface RenderContext {
  /** IANA time zone for dates in the email (the Email page's setting) */
  timeZone: string;
}

/** A date and time as people read it in emails, e.g. "Tuesday, December 22, 3:00 PM EST". */
export function formatEmailDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone,
  }).format(new Date(iso));
}
