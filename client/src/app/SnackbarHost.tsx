'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { SnackbarStack } from '@/app/components/snackbar';
import { subscribeSessionExpired } from '@/lib/api/session';
import {
  dismissAllNotifications,
  dismissNotification,
  getNotifications,
  getServerNotifications,
  notifyError,
  subscribeNotifications,
} from '@/lib/notifications';
import { isSignedInRoute } from '@/lib/routeAccess';

/**
 * Shows the app's snackbars, including the one for a session that ended. That one doesn't
 * leave the page by itself, so the user can still copy what they were writing.
 */
export default function SnackbarHost() {
  const items = useSyncExternalStore(subscribeNotifications, getNotifications, getServerNotifications);

  useEffect(
    () =>
      subscribeSessionExpired(() => {
        if (!isSignedInRoute(window.location.pathname)) return;
        notifyError('Your session has expired. Copy any unsaved work before signing in again.', {
          key: 'session-expired',
          action: { label: 'Sign in', href: '/login' },
        });
      }),
    []
  );

  return (
    <SnackbarStack items={items} onDismiss={dismissNotification} onDismissAll={dismissAllNotifications} />
  );
}
