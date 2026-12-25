import type { ReactNode } from 'react';

/** Where a check of whether the user may see a page stands. */
export type AccessStatus = 'checking' | 'allowed' | 'denied';

/**
 * A page behind an access check. While the check runs the page is already there, so its data
 * loads at the same time instead of after. It shows its skeletons then, but can't be used until
 * it's allowed. The API refuses the data itself to anyone who may not have it.
 */
export function GuardedContent({ status, children }: { status: AccessStatus; children: ReactNode }) {
  if (status === 'denied') return null;
  return (
    // display: contents keeps the page's own layout; the div only carries `inert`
    <div style={{ display: 'contents' }} inert={status === 'checking'}>
      {children}
    </div>
  );
}
