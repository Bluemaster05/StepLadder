import { useEffect } from 'react';
import { dismissNotification, notifyError } from '@/lib/notifications';

/**
 * A snackbar for as long as `message` is set, e.g. while a page that already has its data
 * can't refresh it. It goes away once that works again or the page is left. If the user
 * dismisses it, it stays away until the message changes.
 */
export function useErrorSnackbar(key: string, message: string | null): void {
  useEffect(() => {
    if (message === null) return;
    notifyError(message, { key });
    return () => dismissNotification(key);
  }, [key, message]);
}
