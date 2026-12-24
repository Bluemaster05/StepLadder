'use client';

import { useEffect } from 'react';

const LEAVE_MESSAGE = 'Leave without saving? Your changes will be lost.';

/** The link a click would follow in this tab to another page of the app, if any. */
function followedLink(e: MouseEvent): HTMLAnchorElement | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const link = e.target instanceof Element ? e.target.closest('a') : null;
  if (!link || !link.href || link.hasAttribute('download')) return null;
  if (link.target && link.target !== '_self') return null;
  if (link.origin !== window.location.origin || link.pathname === window.location.pathname) return null;
  return link;
}

/**
 * While `isDirty`, asks before the page is left: by closing the tab, reloading, or following
 * a link in the app, which never reaches `beforeunload`.
 */
export function useUnsavedChangesWarning(isDirty: boolean): void {
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      if (!followedLink(e) || window.confirm(LEAVE_MESSAGE)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    // On the way down, before the link's own handler navigates
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('click', onClick, true);
    };
  }, [isDirty]);
}
