'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { notifySubmissionGraded } from '@/lib/submissionEvents';
import {
  getSubmissionById,
  regradeSubmission,
  updateSubmission,
  type GradingStatusResponseDto,
  type SubmissionResponseDto,
} from '@/lib/api/submissions.api';
import type { GraderQueueItemDto, GraderQueueLatestDto } from '@/lib/api/grader-queue.api';
import {
  draftFrom,
  extractId,
  feedbackToSave,
  isDraftUntouched,
  latestFromSubmission,
  type GradeDraft,
} from '@/app/components/assignment-grader/types';
import { isAutogradeActive } from '@/app/components/grading-status/types';
import { useGradingStatusPolling } from './useGradingStatusPolling';

const SAVE_ERROR_MESSAGE = "Couldn't save this grade. Try again.";
const REGRADE_ERROR_MESSAGE = 'Failed to re-run grading.';
/** How long a list loaded meanwhile may not have a saved grade yet */
const SETTLE_MS = 3000;

function withId(set: Set<number>, id: number): Set<number> {
  return new Set(set).add(id);
}

function withoutId(set: Set<number>, id: number): Set<number> {
  const next = new Set(set);
  next.delete(id);
  return next;
}

function withoutKey(record: Record<number, string>, id: number): Record<number, string> {
  const next = { ...record };
  delete next[id];
  return next;
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

/**
 * Grading state and actions for the grader: the attempts of the rows opened so far, grade
 * drafts, saving, re-running the autograder, and following autograding of the listed rows until
 * it finishes. `latestUpdates` holds what changed since the rows were listed, by submission id.
 */
export function useSubmissionGrading(rows: GraderQueueItemDto[]) {
  const [submissions, setSubmissions] = useState<SubmissionResponseDto[]>([]);
  const [latestUpdates, setLatestUpdates] = useState<Record<number, GraderQueueLatestDto>>({});
  const [gradeDrafts, setGradeDrafts] = useState<Record<number, GradeDraft>>({});
  const [savingSubIds, setSavingSubIds] = useState<Set<number>>(new Set());
  const [saveSuccessIds, setSaveSuccessIds] = useState<Set<number>>(new Set());
  const [saveErrors, setSaveErrors] = useState<Record<number, string>>({});
  const [regradingSubIds, setRegradingSubIds] = useState<Set<number>>(new Set());
  const [regradeErrors, setRegradeErrors] = useState<Record<number, string>>({});

  // Lets async callbacks compare an update with the version the draft was made from
  const submissionsRef = useRef(submissions);
  useEffect(() => {
    submissionsRef.current = submissions;
  }, [submissions]);

  const clearLatestUpdates = useCallback(() => setLatestUpdates({}), []);

  // Newer copies replace the old ones; a draft follows only if the grader hasn't edited it
  const applyUpdates = useCallback((updates: SubmissionResponseDto[]) => {
    if (updates.length === 0) return;
    const byId = new Map(updates.map((update) => [update.id, update]));
    const previous = submissionsRef.current;

    setSubmissions((prev) => {
      const known = new Set(prev.map((s) => s.id));
      return [...prev.map((s) => byId.get(s.id) ?? s), ...updates.filter((s) => !known.has(s.id))];
    });
    setLatestUpdates((prev) => ({
      ...prev,
      ...Object.fromEntries(updates.map((s) => [s.id, latestFromSubmission(s)])),
    }));
    setGradeDrafts((prev) => {
      const next = { ...prev };
      byId.forEach((updated, id) => {
        const old = previous.find((s) => s.id === id);
        if (!old || isDraftUntouched(next[id], old)) next[id] = draftFrom(updated);
      });
      return next;
    });
  }, []);

  const handleAutogradeSettled = useCallback(
    async (settled: GradingStatusResponseDto[]) => {
      setLatestUpdates((prev) => ({
        ...prev,
        ...Object.fromEntries(
          settled.map((s) => [
            s.submissionId,
            {
              id: s.submissionId,
              grade: s.grade,
              status: s.status,
              gradingError: s.errorReason,
              createdAt: s.submittedAt,
              gradingQueuedAt: s.queuedAt,
              gradingStartedAt: s.startedAt,
              gradingFinishedAt: s.finishedAt,
            },
          ])
        ),
      }));
      // Feedback is only needed for attempts that have been opened
      const opened = new Set(submissionsRef.current.map((s) => s.id));
      const ids = [...new Set(settled.map((s) => s.submissionId))].filter((id) => opened.has(id));
      const results = await Promise.all(ids.map((id) => getSubmissionById(id).catch(() => null)));
      applyUpdates(results.flatMap((res) => (res?.success && res.data ? [res.data] : [])));
    },
    [applyUpdates]
  );

  const activeAutogradeIds = useMemo(
    () =>
      [
        ...submissions,
        ...rows.map((row) => latestUpdates[row.latest.id] ?? row.latest),
      ]
        .filter((s) => isAutogradeActive(s.status))
        .map((s) => s.id),
    [submissions, rows, latestUpdates]
  );
  const { timelines: gradingTimelines, clockOffsetMs: gradingClockOffsetMs } =
    useGradingStatusPolling(activeAutogradeIds, handleAutogradeSettled);

  const handleDraftChange = useCallback(
    (subId: number, field: 'grade' | 'feedback', value: string) => {
      setGradeDrafts((prev) => ({
        ...prev,
        [subId]: { ...(prev[subId] ?? { grade: '', feedback: '' }), [field]: value },
      }));
    },
    []
  );

  const handleSaveGrade = useCallback(
    /** Whether it was saved */
    async (subId: number): Promise<boolean> => {
      const draft = gradeDrafts[subId];
      const sub = submissions.find((s) => s.id === subId);
      // The grading panel only enables saving with a score in range
      if (!draft || !sub || draft.grade.trim() === '') return false;
      const grade = Number(draft.grade);
      if (Number.isNaN(grade)) return false;
      const feedbackHtml = feedbackToSave(sub, draft.feedback);

      setSaveErrors((prev) => withoutKey(prev, subId));
      setSavingSubIds((prev) => withId(prev, subId));
      try {
        const res = await updateSubmission(subId, { grade, feedback_html: feedbackHtml });
        if (res.success && res.data) {
          const saved = res.data;
          notifySubmissionGraded(subId);
          const updated: SubmissionResponseDto = {
            ...sub,
            ...saved,
            grade,
            feedbackHtml,
            gradedBy: saved.gradedBy ?? sub.gradedBy,
            solution: sub.solution
              ? {
                  ...sub.solution,
                  ...(saved.solution ?? {}),
                  step: extractId(saved.solution?.step) || extractId(sub.solution.step),
                  user: extractId(saved.solution?.user) || extractId(sub.solution.user),
                }
              : saved.solution,
          };
          setSubmissions((prev) => prev.map((s) => (s.id === subId ? updated : s)));
          setLatestUpdates((prev) => ({ ...prev, [subId]: latestFromSubmission(updated) }));
          setSaveSuccessIds((prev) => withId(prev, subId));
          setTimeout(() => setSaveSuccessIds((prev) => withoutId(prev, subId)), SETTLE_MS);
          return true;
        }
        setSaveErrors((prev) => ({ ...prev, [subId]: res.error?.message || SAVE_ERROR_MESSAGE }));
      } catch (err: unknown) {
        setSaveErrors((prev) => ({ ...prev, [subId]: errorMessage(err, SAVE_ERROR_MESSAGE) }));
      } finally {
        setSavingSubIds((prev) => withoutId(prev, subId));
      }
      return false;
    },
    [gradeDrafts, submissions]
  );

  const handleRegrade = useCallback(
    async (subId: number) => {
      setRegradeErrors((prev) => withoutKey(prev, subId));
      setRegradingSubIds((prev) => withId(prev, subId));
      try {
        const res = await regradeSubmission(subId);
        if (res.success && res.data) {
          applyUpdates([res.data]);
        } else {
          setRegradeErrors((prev) => ({ ...prev, [subId]: res.error?.message || REGRADE_ERROR_MESSAGE }));
        }
      } catch (err: unknown) {
        setRegradeErrors((prev) => ({ ...prev, [subId]: errorMessage(err, REGRADE_ERROR_MESSAGE) }));
      } finally {
        setRegradingSubIds((prev) => withoutId(prev, subId));
      }
    },
    [applyUpdates]
  );

  return {
    submissions,
    applyUpdates,
    latestUpdates,
    clearLatestUpdates,
    gradeDrafts,
    savingSubIds,
    saveSuccessIds,
    saveErrors,
    regradingSubIds,
    regradeErrors,
    gradingTimelines,
    gradingClockOffsetMs,
    handleDraftChange,
    handleSaveGrade,
    handleRegrade,
  };
}
