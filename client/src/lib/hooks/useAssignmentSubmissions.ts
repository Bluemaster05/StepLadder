'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getSubmissions, type SubmissionResponseDto } from '@/lib/api/submissions.api';
import { getCourseById, getCourseMembers } from '@/lib/api/courses.api';
import { calculateCourseNeedsGradingCount } from '@/app/components/course/types';
import { extractId, memberIdSet } from '@/app/components/assignment-grader/types';
import { isAutogradeActive } from '@/app/components/grading-status/types';
import {
  SUBMISSION_GRADED_EVENT,
  SUBMISSION_GRADED_STORAGE_KEY,
} from '@/lib/submissionEvents';

/** While a submission to these steps is being autograded */
const ACTIVE_POLL_MS = 10_000;
/** Otherwise; grading elsewhere, or in another tab, still shows up within a minute */
const IDLE_POLL_MS = 60_000;
/** Switching tabs can fire several events at once; they share one request */
const MIN_REFRESH_GAP_MS = 2_000;

export interface AssignmentSubmissions {
  /** Null until the first load */
  submissions: SubmissionResponseDto[] | null;
  /** Current course members and the teacher; null if the member list couldn't be loaded */
  authorIds: Set<number> | null;
  needsGradingCount: number;
}

/**
 * The staff assignment pages' one copy of the submissions list: it feeds the needs-grading count
 * and the per-step submitted counts. It refreshes when a submission is graded (here or in another
 * tab) and when the tab comes back, and polls only while the tab is visible.
 */
export function useAssignmentSubmissions(courseId: number, stepIds: number[]): AssignmentSubmissions {
  const [submissions, setSubmissions] = useState<SubmissionResponseDto[] | null>(null);
  const [authorIds, setAuthorIds] = useState<Set<number> | null>(null);
  // The request in flight; callers share it instead of starting another
  const inFlightRef = useRef<Promise<SubmissionResponseDto[] | null> | null>(null);
  const lastFetchRef = useRef(0);

  const stepIdsKey = stepIds.join(',');
  const stepIdSet = useMemo(
    () => new Set(stepIdsKey ? stepIdsKey.split(',').map(Number) : []),
    [stepIdsKey]
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getCourseMembers(courseId).catch(() => null),
      getCourseById(courseId).catch(() => null),
    ]).then(([membersRes, courseRes]) => {
      if (cancelled) return;
      setAuthorIds(
        memberIdSet(
          membersRes?.success ? membersRes.data : null,
          courseRes?.success ? courseRes.data?.teacher_id : null
        )
      );
    });
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  // Null when skipped (one just finished) or when it fails
  const fetchLatest = useCallback((force: boolean): Promise<SubmissionResponseDto[] | null> => {
    if (inFlightRef.current) return inFlightRef.current;
    if (!force && Date.now() - lastFetchRef.current < MIN_REFRESH_GAP_MS) return Promise.resolve(null);
    lastFetchRef.current = Date.now();
    const request = getSubmissions()
      .then((res) => (res.success && res.data ? res.data : null))
      .catch(() => null)
      .finally(() => {
        inFlightRef.current = null;
      });
    inFlightRef.current = request;
    return request;
  }, []);

  const refresh = useCallback(
    (force: boolean) =>
      fetchLatest(force).then((latest) => {
        if (latest) setSubmissions(latest);
      }),
    [fetchLatest]
  );

  useEffect(() => {
    let cancelled = false;
    fetchLatest(true).then((latest) => {
      if (latest && !cancelled) setSubmissions(latest);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchLatest]);

  const hasActiveAutograding = useMemo(
    () =>
      (submissions ?? []).some(
        (s) => s.solution && stepIdSet.has(extractId(s.solution.step)) && isAutogradeActive(s.status)
      ),
    [submissions, stepIdSet]
  );

  useEffect(() => {
    const onGraded = () => void refresh(true);
    const onStorage = (e: StorageEvent) => {
      if (e.key === SUBMISSION_GRADED_STORAGE_KEY) void refresh(true);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh(false);
    };
    const timer = setInterval(onVisible, hasActiveAutograding ? ACTIVE_POLL_MS : IDLE_POLL_MS);

    window.addEventListener(SUBMISSION_GRADED_EVENT, onGraded);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener(SUBMISSION_GRADED_EVENT, onGraded);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [hasActiveAutograding, refresh]);

  const needsGradingCount = useMemo(
    () => (submissions ? calculateCourseNeedsGradingCount(submissions, stepIdSet, authorIds) : 0),
    [submissions, stepIdSet, authorIds]
  );

  return { submissions, authorIds, needsGradingCount };
}
