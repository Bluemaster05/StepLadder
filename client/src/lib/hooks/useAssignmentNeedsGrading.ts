'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { getSubmissions } from '@/lib/api/submissions.api';
import { calculateCourseNeedsGradingCount } from '@/app/components/course/types';
import {
  SUBMISSION_GRADED_EVENT,
  SUBMISSION_GRADED_STORAGE_KEY,
} from '@/lib/submissionEvents';

/**
 * Computes how many step submissions currently require grading for the given assignment steps,
 * and keeps the count up-to-date whenever submissions are graded (locally, in another tab,
 * on window focus, or via background autograding).
 */
export function useAssignmentNeedsGrading(stepIds: number[]): number {
  const [needsGradingCount, setNeedsGradingCount] = useState<number>(0);

  const stepIdsKey = stepIds.join(',');
  const stepIdSet = useMemo(() => new Set(stepIds), [stepIdsKey]);

  const refreshCount = useCallback(async () => {
    if (stepIdSet.size === 0) {
      setNeedsGradingCount(0);
      return;
    }

    try {
      const res = await getSubmissions();
      if (res.success && res.data) {
        const count = calculateCourseNeedsGradingCount(res.data, stepIdSet);
        setNeedsGradingCount(count);
      }
    } catch {
      // Keep existing count on transient error
    }
  }, [stepIdSet]);

  useEffect(() => {
    refreshCount();
  }, [refreshCount]);

  useEffect(() => {
    if (stepIdSet.size === 0) return;

    // 1. Listen for local submission graded events
    const handleSubmissionGraded = () => {
      refreshCount();
    };

    // 2. Listen for cross-tab submission graded events
    const handleStorage = (e: StorageEvent) => {
      if (e.key === SUBMISSION_GRADED_STORAGE_KEY) {
        refreshCount();
      }
    };

    // 3. Refresh when window gains focus or tab becomes visible
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshCount();
      }
    };

    window.addEventListener(SUBMISSION_GRADED_EVENT, handleSubmissionGraded);
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', refreshCount);
    document.addEventListener('visibilitychange', handleVisibility);

    // 4. Periodic polling interval for autograding resolution (10s)
    const interval = setInterval(refreshCount, 10000);

    return () => {
      window.removeEventListener(SUBMISSION_GRADED_EVENT, handleSubmissionGraded);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', refreshCount);
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(interval);
    };
  }, [stepIdSet, refreshCount]);

  return needsGradingCount;
}

