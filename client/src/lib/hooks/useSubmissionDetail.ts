'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  getSubmissionDetail,
  rerunGradingRun,
  submissionUploadFileUrl,
  type SubmissionDetailDto,
} from '@/lib/api/grading-runs.api';
import { SERVER_UNREACHABLE_MESSAGE, SERVER_UNREACHABLE_RETRYING_MESSAGE } from '@/lib/api/errorMessage';
import { isRunActive, type GradingRunsRole } from '@/app/components/grading-runs/types';
import { useCanOpenCourse } from './useCanOpenCourse';

const ACTIVE_POLL_MS = 2000;

interface DetailState {
  submissionId: number;
  submission: SubmissionDetailDto | null;
  error: string | null;
}

function isBeingGraded(submission: SubmissionDetailDto): boolean {
  return isRunActive(submission.status) || submission.runs.some((run) => isRunActive(run.status));
}

/**
 * Loads one submission with its grading runs (polling while it's being graded) and
 * re-runs it. A re-run adds a run to this submission, so the page stays and reloads.
 */
export function useSubmissionDetail(submissionId: number, role: GradingRunsRole) {
  const [state, setState] = useState<DetailState | null>(null);
  // Bumped after a re-run to load the new run right away
  const [reloadKey, setReloadKey] = useState(0);
  const [isRerunning, setIsRerunning] = useState(false);
  const [rerunError, setRerunError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      let active = false;
      try {
        const res = await getSubmissionDetail(submissionId);
        if (cancelled) return;
        if (res.success) {
          setState({ submissionId, submission: res.data, error: null });
          active = isBeingGraded(res.data);
        } else {
          setState((prev) => ({
            submissionId,
            submission: prev?.submissionId === submissionId ? prev.submission : null,
            // The API's own message for a bad id is about its format
            error: res.error.code === '400' ? 'Submission not found.' : res.error.message,
          }));
        }
      } catch {
        if (cancelled) return;
        setState((prev) => ({
          submissionId,
          submission: prev?.submissionId === submissionId ? prev.submission : null,
          error: SERVER_UNREACHABLE_RETRYING_MESSAGE,
        }));
        active = true;
      }
      if (active && !cancelled) {
        timer = setTimeout(() => void load(), ACTIVE_POLL_MS);
      }
    };

    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [submissionId, reloadKey]);

  // Object.is, since a bad id in the URL is NaN
  const current = state && Object.is(state.submissionId, submissionId) ? state : null;
  const submission = current?.submission ?? null;
  const canOpenCourse = useCanOpenCourse(submission?.courseId ?? null);
  const latestRunId = submission?.runs[0]?.id ?? null;

  const onRerun = useCallback(async () => {
    if (latestRunId === null) return;
    setIsRerunning(true);
    setRerunError(null);
    try {
      // Re-running any run of a submission grades the submission again
      const res = await rerunGradingRun(latestRunId);
      if (!res.success) {
        setRerunError(res.error.message);
        return;
      }
      setReloadKey((key) => key + 1);
    } catch {
      setRerunError(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setIsRerunning(false);
    }
  }, [latestRunId]);

  return {
    submission,
    loading: current === null,
    error: current?.error ?? null,
    canRerun: submission !== null && submission.canRerun && latestRunId !== null,
    isRerunning,
    rerunError,
    onRerun,
    submissionFileUrl: submission?.submissionFileAvailable
      ? submissionUploadFileUrl(submission.id)
      : null,
    gradingPageHref: submission && canOpenCourse
      ? `/${role}/courses/${submission.courseId}/assignments/${submission.assignmentId}/grading/${submission.stepId}`
      : null,
    backLinks: submission
      ? [
          ...(canOpenCourse
            ? [
                {
                  href: `/${role}/courses/${submission.courseId}/assignments/${submission.assignmentId}/grading-runs`,
                  label: `${submission.assignmentTitle} runs`,
                },
              ]
            : []),
          { href: `/${role}/grading-runs`, label: 'All grading runs' },
        ]
      : [{ href: `/${role}/grading-runs`, label: 'All grading runs' }],
    runHref: (id: number) => `/${role}/grading-runs/${id}`,
    submissionHref: (id: number) => `/${role}/submissions/${id}`,
  };
}
