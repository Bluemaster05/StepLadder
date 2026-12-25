'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { getCourses, getCourseById } from '@/lib/api/courses.api';
import { getAssignments, getAssignmentById } from '@/lib/api/assignments.api';
import { getSteps } from '@/lib/api/steps.api';
import { rerunLatest } from '@/lib/api/grading-runs.api';
import { courseOptionLabel, toShellCourse } from '@/app/components/app-shell/types';
import {
  filtersFromSearchParams,
  filtersToSearchParams,
  withFixedScope,
  type FixedRunScope,
  type GradingRunsFilters,
  type GradingRunsRole,
  type RunFilterOption,
  type RunFilterOptions,
} from '@/app/components/grading-runs/types';
import { useGradingRuns } from './useGradingRuns';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { actionErrors, notifySuccess } from '@/lib/notifications';

const actionError = actionErrors('grading-rerun');

/** Options for one dropdown, tagged with the parent id they were loaded for. */
interface OptionsFor {
  parentId: number | null;
  items: RunFilterOption[];
}

/**
 * Container logic for the grading runs pages: filters live in the URL, the course /
 * assignment / step dropdowns load as the user narrows down, and each student's latest
 * submission on a step can be re-run in bulk. `fixed` pins the course and assignment for the assignment view.
 */
export function useGradingRunsPage(role: GradingRunsRole, fixed: FixedRunScope = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const fixedCourseId = fixed.courseId;
  const fixedAssignmentId = fixed.assignmentId;

  const filters = useMemo(
    () =>
      withFixedScope(filtersFromSearchParams(new URLSearchParams(searchParams.toString())), {
        courseId: fixedCourseId,
        assignmentId: fixedAssignmentId,
      }),
    [searchParams, fixedCourseId, fixedAssignmentId]
  );

  const onFiltersChange = useCallback(
    (next: GradingRunsFilters) => {
      const query = filtersToSearchParams(next, {
        courseId: fixedCourseId,
        assignmentId: fixedAssignmentId,
      }).toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname, fixedCourseId, fixedAssignmentId]
  );

  const data = useGradingRuns(filters);

  // --- Dropdown options ---
  const [courses, setCourses] = useState<RunFilterOption[]>([]);
  const [assignments, setAssignments] = useState<OptionsFor>({ parentId: null, items: [] });
  const [steps, setSteps] = useState<OptionsFor>({ parentId: null, items: [] });
  const [archivedCourse, setArchivedCourse] = useState<{ courseId: number; archived: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const courseRole = role === 'teacher' ? 'teacher' : 'ta';
    getCourses()
      .then((res) => {
        if (cancelled || !res.success) return;
        const own = res.data.map(toShellCourse).filter((c) => c.role === courseRole);
        setCourses(own.map((c) => ({ id: c.id, label: courseOptionLabel(c, own) })));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [role]);

  useEffect(() => {
    const courseId = filters.courseId;
    if (courseId === null) return;
    let cancelled = false;
    Promise.all([getAssignments(courseId), getCourseById(courseId)])
      .then(([assignmentsRes, courseRes]) => {
        if (cancelled) return;
        if (assignmentsRes.success) {
          setAssignments({
            parentId: courseId,
            items: assignmentsRes.data.map((a) => ({ id: a.id, label: a.title })),
          });
        }
        if (courseRes.success && courseRes.data) {
          setArchivedCourse({ courseId, archived: Boolean(courseRes.data.archivedAt) });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [filters.courseId]);

  useEffect(() => {
    const assignmentId = filters.assignmentId;
    if (assignmentId === null) return;
    let cancelled = false;
    getSteps(assignmentId)
      .then((res) => {
        if (cancelled || !res.success) return;
        setSteps({
          parentId: assignmentId,
          items: [...res.data]
            .sort((a, b) => a.order - b.order)
            .map((s) => ({ id: s.id, label: `Step ${s.order}` })),
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [filters.assignmentId]);

  const filterOptions: RunFilterOptions = {
    courses,
    assignments: assignments.parentId === filters.courseId ? assignments.items : [],
    steps: steps.parentId === filters.assignmentId ? steps.items : [],
  };

  // --- Titles for the assignment view ---
  const [scopeTitles, setScopeTitles] = useState<{ course: string; assignment: string } | null>(null);
  useEffect(() => {
    if (!fixedCourseId || !fixedAssignmentId) return;
    let cancelled = false;
    Promise.all([getCourseById(fixedCourseId), getAssignmentById(fixedAssignmentId)])
      .then(([course, assignment]) => {
        if (cancelled) return;
        setScopeTitles({
          course: course.success && course.data ? course.data.title : 'Course',
          assignment: assignment.success && assignment.data ? assignment.data.title : 'Assignment',
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [fixedCourseId, fixedAssignmentId]);

  // --- Bulk re-run ---
  const [rerunningStepId, setRerunningStepId] = useState<number | null>(null);
  const { refresh } = data;

  const onRerunLatest = useCallback(
    async (stepId: number) => {
      actionError.clear();
      setRerunningStepId(stepId);
      try {
        const res = await rerunLatest(stepId);
        if (res.success) {
          const { requeued, skipped } = res.data;
          notifySuccess(
            `Queued ${requeued} submission${requeued === 1 ? '' : 's'} for re-grading` +
              (skipped.length ? `; skipped ${skipped.length} (${skipped[0].reason})` : '') +
              '.'
          );
          refresh();
        } else {
          actionError.show(res.error.message);
        }
      } catch {
        actionError.show(SERVER_UNREACHABLE_MESSAGE);
      } finally {
        setRerunningStepId(null);
      }
    },
    [refresh]
  );

  const runHref = useCallback((runId: number) => `/${role}/grading-runs/${runId}`, [role]);

  const courseArchived =
    filters.courseId !== null && archivedCourse?.courseId === filters.courseId
      ? archivedCourse.archived
      : false;

  return {
    ...data,
    filters,
    onFiltersChange,
    filterOptions,
    scopeTitles,
    courseArchived,
    rerunningStepId,
    onRerunLatest: courseArchived ? undefined : onRerunLatest,
    runHref,
  };
}
