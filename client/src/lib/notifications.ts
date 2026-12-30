import type { SnackbarContent, SnackbarItem } from '@/app/components/snackbar/types';

/**
 * Snackbars from anywhere in container code, shown by SnackbarHost in the root layout.
 *
 * - Something the user did failed: `actionErrors(key).show`, or `notifyError`. It stays until
 *   it's dismissed or the action is tried again, so it can't be missed.
 * - It worked, and nothing else on the page shows that: `notifySuccess`. It goes away by itself.
 * - A notification for the user came in: `notifyArrival`. It goes away by itself too.
 *
 * What a form field needs fixed stays next to the field, and content that couldn't be loaded
 * gets a `LoadError` in its place.
 */
const SUCCESS_MS = 6000;
const ARRIVAL_MS = 8000;

interface NotifyOptions extends Omit<SnackbarContent, 'message' | 'tone'> {
  /** Replaces the snackbar shown for the same key. Defaults to the message. */
  key?: string;
}

const NONE: SnackbarItem[] = [];
let items: SnackbarItem[] = NONE;
let version = 0;
const listeners = new Set<() => void>();

function setItems(next: SnackbarItem[]): void {
  items = next;
  listeners.forEach((listener) => listener());
}

function show(content: SnackbarContent & { key?: string }, durationMs: number | null): void {
  const key = content.key ?? content.message;
  version += 1;
  setItems([...items.filter((item) => item.key !== key), { ...content, key, durationMs, version }]);
}

/** Stays up until the user dismisses it, or `dismissNotification(key)` does. */
export function notifyError(message: string, options: NotifyOptions = {}): void {
  show({ ...options, message, tone: 'error' }, null);
}

/** Goes away by itself after a few seconds. */
export function notifySuccess(message: string, options: NotifyOptions = {}): void {
  show({ ...options, message, tone: 'success' }, SUCCESS_MS);
}

/** For the in-app notifications under the bell. Goes away by itself after a few seconds. */
export function notifyArrival(message: string, options: NotifyOptions = {}): void {
  show({ ...options, message, tone: 'notification' }, ARRIVAL_MS);
}

export function dismissNotification(key: string): void {
  if (items.some((item) => item.key === key)) setItems(items.filter((item) => item.key !== key));
}

export function dismissAllNotifications(): void {
  if (items.length > 0) setItems(NONE);
}

/**
 * The error of a page's actions, kept in one snackbar. Call `clear` when an action starts, so
 * the last attempt's error doesn't stay up after this one works.
 */
export function actionErrors(key: string) {
  return {
    show: (message: string, options: Omit<NotifyOptions, 'key'> = {}) => notifyError(message, { ...options, key }),
    clear: () => dismissNotification(key),
  };
}

export function subscribeNotifications(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getNotifications(): SnackbarItem[] {
  return items;
}

/** Nothing is shown while rendering on the server. */
export function getServerNotifications(): SnackbarItem[] {
  return NONE;
}
