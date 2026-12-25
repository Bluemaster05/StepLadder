import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { loadErrorMessage } from '@/lib/api/required';

/**
 * For pages that only send the user on to another one. `find` works out where to; it throws
 * (see `required`) when it can't tell because a request failed, which the page then shows
 * instead of guessing. `key` changes when the answer would.
 */
export function useRedirect(key: string, find: () => Promise<string>) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    find()
      .then((href) => {
        if (!cancelled) router.replace(href);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(loadErrorMessage(err));
      });
    return () => {
      cancelled = true;
    };
    // `find` is new on every render; `key` changes when its answer would
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt, router]);

  const onRetry = useCallback(() => {
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  return { error, onRetry };
}
