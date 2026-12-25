import { useEffect } from 'react';
import { checkApiFile, isApiUrl } from '@/lib/api/files.api';
import { notifyError } from '@/lib/notifications';

/**
 * Set on a link that shouldn't be checked first, as `data-unchecked`: the check would repeat
 * expensive work, or it was already done.
 */
export const UNCHECKED = 'unchecked';

function follow(link: HTMLAnchorElement): void {
  const copy = document.createElement('a');
  copy.href = link.href;
  if (link.hasAttribute('download')) copy.download = link.download;
  copy.dataset[UNCHECKED] = 'true';
  document.body.append(copy);
  copy.click();
  copy.remove();
}

/**
 * Checks links to the API's files (attachments, submissions, graders) before following them.
 * A file that can't be opened then shows a snackbar, where the browser would leave the app
 * for a page of JSON. Ctrl-click and the like go straight through.
 */
export function useApiFileLinks(): void {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest('a') : null;
      if (!link?.href || UNCHECKED in link.dataset || !isApiUrl(link.href)) return;
      e.preventDefault();

      // Opened during the click, or the browser would block it as a pop-up
      const tab = link.target === '_blank' ? window.open('', '_blank') : null;
      if (tab) tab.opener = null;
      void checkApiFile(link.href).then((res) => {
        if (!res.success) {
          tab?.close();
          notifyError(res.error.message);
        } else if (tab) {
          tab.location.replace(link.href);
        } else {
          follow(link);
        }
      });
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
}
