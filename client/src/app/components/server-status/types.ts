export interface ServerUnavailableViewProps {
  /** A health check is running right now. */
  retrying: boolean;
  /** Seconds between automatic checks, for the copy. */
  pollSeconds: number;
  onRetry: () => void;
}
