'use client';

import { useEffect, useState } from 'react';
import { getSimilaritySummary } from '@/lib/api/similarity.api';

/** Flags waiting for review on an assignment. Undefined while loading, null if it couldn't be loaded. */
export function useSimilarityOpenCount(assignmentId: number): number | null | undefined {
  const [loaded, setLoaded] = useState<{ assignmentId: number; count: number | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getSimilaritySummary(assignmentId)
      .then((res) => {
        if (!cancelled) setLoaded({ assignmentId, count: res.success ? res.data.openCount : null });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ assignmentId, count: null });
      });
    return () => {
      cancelled = true;
    };
  }, [assignmentId]);

  return loaded?.assignmentId === assignmentId ? loaded.count : undefined;
}
