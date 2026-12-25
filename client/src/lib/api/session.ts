/**
 * Tells the app when the user's session has ended: the API refused both the access token and
 * the refresh token. It's reported once until the session works again, since every request a
 * page makes after that fails the same way.
 */
const listeners = new Set<() => void>();
let expired = false;

export function subscribeSessionExpired(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function reportSessionExpired(): void {
  if (expired) return;
  expired = true;
  listeners.forEach((listener) => listener());
}

/** The session works (again), e.g. after signing in from another tab. */
export function reportSessionActive(): void {
  expired = false;
}
