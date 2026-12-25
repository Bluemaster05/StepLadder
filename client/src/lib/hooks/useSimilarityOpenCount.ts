'use client';

import { useEffect, useState } from 'react';
import { getSimilaritySummary } from '@/lib/api/similarity.api';

/** Flags waiting for review on an assignment. Null until it is known. */
export function useSimilarityOpenCount(assignmentId: number): number | null {
  const [loaded, setLoaded] = useState<{ assignmentId: number; count: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getSimilaritySummary(assignmentId)
      .then((res) => {
        if (!cancelled && res.success) setLoaded({ assignmentId, count: res.data.openCount });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [assignmentId]);

  return loaded?.assignmentId === assignmentId ? loaded.count : null;
}
