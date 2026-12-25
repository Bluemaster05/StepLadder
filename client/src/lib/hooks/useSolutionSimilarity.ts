'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSolutionSimilarity, type SolutionSimilarityDto } from '@/lib/api/similarity.api';

/**
 * Similarity flags on the work open in the grader. Null while they load, and when they
 * couldn't be: grading goes on without them.
 */
export function useSolutionSimilarity(solutionId: number) {
  const [loaded, setLoaded] = useState<{ solutionId: number; flags: SolutionSimilarityDto } | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getSolutionSimilarity(solutionId)
      .then((res) => {
        if (!cancelled && res.success) setLoaded({ solutionId, flags: res.data });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [solutionId, reloadToken]);

  return {
    similarity: loaded?.solutionId === solutionId ? loaded.flags : null,
    reload: useCallback(() => setReloadToken((n) => n + 1), []),
  };
}
