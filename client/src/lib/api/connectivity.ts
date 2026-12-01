import { apiUrl } from './client-settings/baseUrl';

/**
 * Whether the API can be reached. Nothing polls while things work: a request that can't
 * reach the API (see customFetch) starts a couple of health checks, and only if they all
 * fail does the status become "offline". While offline the health check runs every few
 * seconds, and the first success brings the status back to "online". The browser's own
 * offline/online events start the same checks without waiting for a request.
 *
 * - online: requests are getting answers
 * - checking: a request just failed; confirming before anything is shown
 * - offline: confirmed; the app shows the "can't reach the server" screen
 */
export type ConnectionStatus = 'online' | 'checking' | 'offline';

export interface ConnectionState {
  status: ConnectionStatus;
  /** A health check is in flight while offline (shown on the "Try now" button). */
  retrying: boolean;
}

/**
 * Health checks before an outage is confirmed, and the wait between them. The second check
 * keeps a sub-second blip (a wifi hiccup, a dev server reload) from flashing the screen;
 * the short gap keeps a real outage from showing the page for long first.
 */
const CONFIRM_ATTEMPTS = 2;
const CONFIRM_GAP_MS = 300;
/** How often to look for the API while offline. */
export const OFFLINE_POLL_MS = 5000;
/** A health check that takes longer than this counts as a failure. */
const HEALTH_TIMEOUT_MS = 4000;

const HEALTH_PATH = '/api/health';

let state: ConnectionState = { status: 'online', retrying: false };
const listeners = new Set<() => void>();
let pollTimer: ReturnType<typeof setTimeout> | null = null;

const ONLINE: ConnectionState = { status: 'online', retrying: false };

function setState(next: ConnectionState): void {
  if (next.status === state.status && next.retrying === state.retrying) return;
  state = next;
  listeners.forEach((listener) => listener());
}

/**
 * The browser knows right away when its own network drops or comes back. That can't tell
 * whether the API is up, so it only starts the usual checks; it never shows the screen alone.
 */
function onBrowserOffline(): void {
  reportPossibleOutage();
}

function onBrowserOnline(): void {
  void retryConnection();
}

export function subscribeConnection(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener('offline', onBrowserOffline);
    window.addEventListener('online', onBrowserOnline);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener('offline', onBrowserOffline);
      window.removeEventListener('online', onBrowserOnline);
    }
  };
}

export function getConnectionState(): ConnectionState {
  return state;
}

/** Rendering on the server never sees an outage. */
export function getServerConnectionState(): ConnectionState {
  return ONLINE;
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** True when the API answers its health check in time. Bypasses customFetch on purpose. */
async function checkHealth(): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
  try {
    const res = await fetch(apiUrl(HEALTH_PATH), {
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

function stopPolling(): void {
  if (pollTimer !== null) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
}

function backOnline(): void {
  stopPolling();
  setState(ONLINE);
}

function schedulePoll(): void {
  stopPolling();
  pollTimer = setTimeout(() => {
    pollTimer = null;
    void retryConnection();
  }, OFFLINE_POLL_MS);
}

async function confirmOutage(): Promise<void> {
  for (let attempt = 0; attempt < CONFIRM_ATTEMPTS; attempt++) {
    if (attempt > 0) await delay(CONFIRM_GAP_MS);
    // A real request got an answer in the meantime
    if (state.status !== 'checking') return;
    if (await checkHealth()) {
      backOnline();
      return;
    }
  }
  if (state.status !== 'checking') return;
  setState({ status: 'offline', retrying: false });
  schedulePoll();
}

/**
 * A request couldn't reach the API (network error, or a gateway saying the API is down).
 * Starts confirming, unless that's already under way.
 */
export function reportPossibleOutage(): void {
  if (typeof window === 'undefined' || state.status !== 'online') return;
  setState({ status: 'checking', retrying: false });
  void confirmOutage();
}

/** A request got a real answer from the API, so it's up whatever the checks were doing. */
export function reportApiReachable(): void {
  if (state.status !== 'online') backOnline();
}

/** Checks right away while offline (the poll, and the "Try now" button). */
export async function retryConnection(): Promise<void> {
  if (state.status !== 'offline' || state.retrying) return;
  stopPolling();
  setState({ status: 'offline', retrying: true });
  const ok = await checkHealth();
  if (state.status !== 'offline') return;
  if (ok) {
    backOnline();
  } else {
    setState({ status: 'offline', retrying: false });
    schedulePoll();
  }
}
