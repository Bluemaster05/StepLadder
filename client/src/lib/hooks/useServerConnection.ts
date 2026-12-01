import { useCallback, useSyncExternalStore } from 'react';
import {
  getConnectionState,
  getServerConnectionState,
  retryConnection,
  subscribeConnection,
} from '@/lib/api/connectivity';

/** Whether the API is reachable, for the app-wide "can't reach the server" screen. */
export function useServerConnection() {
  const state = useSyncExternalStore(
    subscribeConnection,
    getConnectionState,
    getServerConnectionState
  );
  const onRetry = useCallback(() => {
    void retryConnection();
  }, []);
  return { offline: state.status === 'offline', retrying: state.retrying, onRetry };
}
