'use client';

import type { ReactNode } from 'react';
import { ServerUnavailableView } from '@/app/components/server-status';
import { OFFLINE_POLL_MS } from '@/lib/api/connectivity';
import { useServerConnection } from '@/lib/hooks/useServerConnection';

/**
 * Shows the "can't reach the server" screen over every page once an outage is confirmed.
 * The page stays mounted underneath (made inert), so its state and any typing survive.
 */
export default function ServerConnectionGate({ children }: { children: ReactNode }) {
  const { offline, retrying, onRetry } = useServerConnection();

  return (
    <>
      {/* display: contents keeps the page's own layout; the div only carries `inert` */}
      <div style={{ display: 'contents' }} inert={offline}>
        {children}
      </div>
      {offline && (
        <ServerUnavailableView
          retrying={retrying}
          pollSeconds={OFFLINE_POLL_MS / 1000}
          onRetry={onRetry}
        />
      )}
    </>
  );
}
