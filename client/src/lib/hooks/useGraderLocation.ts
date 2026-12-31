'use client';

import { useMemo } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import type { GraderView } from '@/app/components/assignment-grader/types';

/** The student whose page is open, and the step to start on. */
export interface OpenStudent {
  courseId: number;
  studentId: number;
  /** Null to start on whatever needs grading */
  solutionId: number | null;
}

function toId(value: string | null | undefined): number | null {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function toView(value: string | null | undefined): GraderView {
  return value === 'students' || value === 'graded' ? value : 'needs-grading';
}

/** Which of the grader's lists and which student is open. Kept in the URL, so Back closes a student. */
export function useGraderLocation() {
  const pathname = usePathname();
  const params = useSearchParams();
  const view = toView(params?.get('view'));
  const courseId = toId(params?.get('course'));
  const studentId = toId(params?.get('student'));
  const solutionId = toId(params?.get('work'));

  const open = useMemo<OpenStudent | null>(
    () => (courseId && studentId ? { courseId, studentId, solutionId } : null),
    [courseId, studentId, solutionId]
  );

  const go = (nextView: GraderView, student: OpenStudent | null, replace: boolean) => {
    const query = new URLSearchParams();
    if (nextView !== 'needs-grading') query.set('view', nextView);
    if (student) {
      query.set('course', String(student.courseId));
      query.set('student', String(student.studentId));
      if (student.solutionId !== null) query.set('work', String(student.solutionId));
    }
    const href = query.size > 0 ? `${pathname}?${query}` : pathname;
    // Not the router, which would load the page again for what is only a change of view
    if (replace) window.history.replaceState(null, '', href);
    else window.history.pushState(null, '', href);
  };

  return {
    view,
    open,
    setView: (next: GraderView) => go(next, null, true),
    /** Moving between students replaces the entry, so Back always returns to the list. */
    openStudent: (student: OpenStudent) => go(view, student, open !== null),
    closeStudent: () => go(view, null, false),
  };
}
