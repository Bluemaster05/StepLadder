import type { ReactNode } from 'react';

/** Where a check of whether the user may see a page stands. */
export type AccessStatus = 'checking' | 'allowed' | 'denied';

/**
 * A page behind an access check. While the check runs the page is already mounted, so its data
 * loads at the same time instead of after, but it can't be seen or used until it's allowed.
 * The API refuses the data itself to anyone who may not have it.
 */
export function GuardedContent({ status, children }: { status: AccessStatus; children: ReactNode }) {
  if (status === 'denied') return null;
  const isChecking = status === 'checking';
  return (
    // display: contents keeps the page's own layout; visibility still reaches its elements
    <div style={{ display: 'contents', visibility: isChecking ? 'hidden' : undefined }} inert={isChecking}>
      {children}
    </div>
  );
}
