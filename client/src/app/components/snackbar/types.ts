export type SnackbarTone = 'error' | 'success' | 'info' | 'notification';

/** A button (or link) beside the message, e.g. Restart shell. */
export interface SnackbarAction {
  label: string;
  onClick?: () => void;
  /** Goes to a page instead of running something. */
  href?: string;
  disabled?: boolean;
}

export interface SnackbarContent {
  message: string;
  /** Separate reasons, e.g. each setting that was refused. */
  details?: string[];
  tone?: SnackbarTone;
  action?: SnackbarAction;
}

export interface SnackbarItem extends SnackbarContent {
  /** One snackbar is shown per key; showing the same key again replaces it. */
  key: string;
  /** How long it stays up. Null keeps it until it's dismissed. */
  durationMs: number | null;
  /** Changes each time the key is shown again, which starts its time over. */
  version: number;
}
