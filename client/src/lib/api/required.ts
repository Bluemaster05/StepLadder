import type { ApiResponse } from './types/ApiResponse.type';

/** A page couldn't load something it can't be shown without. Its message is for the user. */
class LoadFailedError extends Error {}

/**
 * The data of a reply the page can't be shown without. Throws when the request failed, for the
 * page to catch and show with `loadErrorMessage`: an empty list would say there is nothing.
 */
export function required<T>(res: ApiResponse<T>): T {
  if (!res.success) throw new LoadFailedError(res.error.message);
  return res.data;
}

/** What to show for an error caught while loading a page. */
export function loadErrorMessage(err: unknown): string {
  if (err instanceof LoadFailedError) return err.message;
  return 'Something went wrong. Try again in a moment.';
}
