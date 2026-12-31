import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getGraderQueueItem,
  getGraderStudentWork,
  listGraderQueue,
  listGraderStudents,
  type GraderQueueDetailDto,
  type GraderQueueItemDto,
  type GraderQueueResponseDto,
  type GraderStudentWorkDto,
} from '@/lib/api/grader-queue.api';
import { updateSubmission } from '@/lib/api/submissions.api';
import { failed, ok } from '@/test/api';
import { prefetchable } from '@/lib/api/sharedRequest';
import { useGraderQueue } from './useGraderQueue';

vi.mock('next/navigation', () => import('@/test/navigation'));
vi.mock('@/lib/api/grader-queue.api');
vi.mock('@/lib/api/steps.api');
vi.mock('@/lib/api/submissions.api');

/** Row 12 is student 1's work on step 2; its latest attempt is 120. */
const row = (id: number, grade: number | null = null) =>
  ({
    solutionId: id,
    courseId: 3,
    assignmentId: 7,
    studentId: Math.floor(id / 10),
    stepId: id % 10,
    studentName: `Student ${Math.floor(id / 10)}`,
    latest: { id: id * 10, grade, status: grade === null ? 'AWAITING_REVIEW' : 'GRADED' },
  }) as GraderQueueItemDto;
const detail = (id: number, grade: number | null = null) =>
  ({
    item: row(id, grade),
    step: { id: id % 10, order: 1 },
    attempts: [{ ...row(id, grade).latest, content: `Answer ${id}` }],
  }) as unknown as GraderQueueDetailDto;
/** A student with work on steps 1 to 3, the first already graded. */
const workOf = (studentId: number) =>
  ({
    courseId: 3,
    studentId,
    assignments: [
      {
        assignmentId: 7,
        steps: [1, 2, 3].map((stepId) => ({ stepId, item: row(studentId * 10 + stepId, stepId === 1 ? 5 : null) })),
      },
    ],
  }) as unknown as GraderStudentWorkDto;
const listOf = (ids: number[]) =>
  ok<GraderQueueResponseDto>({
    items: ids.map((id) => row(id)),
    nextCursor: null,
    totals: { needsGrading: ids.length, graded: 0 },
  });
const student = (studentId: number) => ({ courseId: 3, studentId, needsGrading: 1 });

const solutionIds = (rows: GraderQueueItemDto[]) => rows.map((r) => r.solutionId);

describe('useGraderQueue', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.history.replaceState(null, '', '/teacher/grader');
    vi.mocked(listGraderQueue).mockResolvedValue(listOf([12, 22]));
    vi.mocked(getGraderQueueItem).mockImplementation((id) => Promise.resolve(ok(detail(id))));
    vi.mocked(getGraderStudentWork).mockImplementation((id) => Promise.resolve(ok(workOf(id))));
    vi.mocked(updateSubmission).mockImplementation((id) =>
      Promise.resolve(ok({ id, grade: 7, status: 'GRADED' }))
    );
  });

  const load = async () => {
    const { result } = renderHook(() => useGraderQueue({ courseId: 3 }));
    await waitFor(() => expect(result.current.submissions.rows).toHaveLength(2));
    return result;
  };
  type Result = Awaited<ReturnType<typeof load>>;
  const itemOf = (result: Result, stepId: number) => {
    const item = result.current.student?.work?.assignments[0].steps.find((s) => s.stepId === stepId)?.item;
    if (!item) throw new Error(`No work on step ${stepId}`);
    return item;
  };
  const expanded = (result: Result) => [...(result.current.student?.expandedStepIds ?? [])];
  const grade = async (result: Result, stepId: number) => {
    const item = itemOf(result, stepId);
    act(() => result.current.student?.actions.onDraftChange(item.latest.id, 'grade', '7'));
    await act(async () => result.current.student?.actions.onSaveGrade(item));
  };

  it('lists the oldest work first, with nothing open', async () => {
    const result = await load();
    expect(listGraderQueue).toHaveBeenCalledWith(
      expect.objectContaining({ courseId: 3, state: 'needs-grading', sort: 'waiting' })
    );
    expect(result.current.student).toBeNull();
    expect(getGraderStudentWork).not.toHaveBeenCalled();
    expect(listGraderStudents).not.toHaveBeenCalled();
  });

  it('opens a submission on its student, with only its step expanded', async () => {
    const result = await load();
    act(() => result.current.submissions.onOpen(result.current.submissions.rows[0]));
    await waitFor(() => expect(result.current.student?.details[12]).toBeDefined());
    expect(window.location.search).toBe('?course=3&student=1&work=12');
    expect(expanded(result)).toEqual([2]);
    expect(result.current.student?.focus).toEqual({ stepId: 2 });
    expect(result.current.student?.position).toBe('1 of 2');
    expect(vi.mocked(getGraderQueueItem).mock.calls).toEqual([[12]]);

    act(() => result.current.student?.onToggleStep(1));
    await waitFor(() => expect(result.current.student?.details[11]?.attempts[0].content).toBe('Answer 11'));

    act(() => result.current.student?.onClose());
    expect(window.location.search).toBe('');
    expect(result.current.student).toBeNull();
  });

  it('moves on to the next submission once a grade is saved', async () => {
    const result = await load();
    act(() => result.current.submissions.onOpen(result.current.submissions.rows[0]));
    await waitFor(() => expect(result.current.student?.details[12]).toBeDefined());
    await grade(result, 2);
    await waitFor(() => expect(result.current.student?.work?.studentId).toBe(2));
    expect(window.location.search).toBe('?course=3&student=2&work=22');
    expect(solutionIds(result.current.submissions.rows)).toEqual([22]);
    expect(result.current.submissions.totals).toEqual({ needsGrading: 1, graded: 1 });
  });

  it('stays on the step when saving fails', async () => {
    const result = await load();
    act(() => result.current.submissions.onOpen(result.current.submissions.rows[0]));
    await waitFor(() => expect(result.current.student?.details[12]).toBeDefined());
    vi.mocked(updateSubmission).mockResolvedValue(failed('Down'));
    await grade(result, 2);
    expect(result.current.student?.work?.studentId).toBe(1);
    expect(result.current.student?.actions.saveErrors[120]).toBe('Down');
    expect(result.current.submissions.rows).toHaveLength(2);
  });

  describe('from the students list', () => {
    beforeEach(() => {
      window.history.replaceState(null, '', '/teacher/grader?view=students');
      vi.mocked(listGraderStudents).mockImplementation(({ page = 1 }) =>
        Promise.resolve(
          ok({
            page,
            total: 3,
            totalPages: 2,
            items: page === 1 ? [student(1), student(2)] : [student(4)],
          })
        )
      );
    });

    const openStudent = async (index: number) => {
      const result = await load();
      await waitFor(() => expect(result.current.students.rows).toHaveLength(2));
      act(() => result.current.onOpenStudent(result.current.students.rows[index]));
      await waitFor(() => expect(result.current.student?.work).not.toBeNull());
      return result;
    };

    it('expands everything to grade, and closes each step as it is graded', async () => {
      const result = await openStudent(0);
      expect(expanded(result)).toEqual([2, 3]);
      await waitFor(() => expect(Object.keys(result.current.student?.details ?? {})).toHaveLength(2));
      await grade(result, 2);
      expect(result.current.student?.work?.studentId).toBe(1);
      expect(itemOf(result, 2).latest.grade).toBe(7);
      expect(expanded(result)).toEqual([3]);
      expect(result.current.student?.focus).toEqual({ stepId: 3 });
    });

    it('goes on to the next page after the last student of one', async () => {
      const result = await openStudent(1);
      expect(result.current.student?.position).toBe('2 of 3');
      act(() => result.current.student?.onNext?.());
      await waitFor(() => expect(result.current.student?.work?.studentId).toBe(4));
      expect(result.current.students.page).toBe(2);
      expect(result.current.student?.onNext).toBeNull();
    });
  });

  it('adds what came in since the list was fetched ahead', async () => {
    const load = vi.fn().mockResolvedValueOnce(listOf([12, 22])).mockResolvedValue(listOf([32, 12, 22]));
    const list = prefetchable<Parameters<typeof listGraderQueue>, GraderQueueResponseDto>(load);
    vi.mocked(listGraderQueue).mockImplementation(list);
    list.prefetch({ courseId: 3, state: 'needs-grading', sort: 'waiting', limit: 50 });
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));

    const { result } = renderHook(() => useGraderQueue({ courseId: 3 }));
    await waitFor(() => expect(solutionIds(result.current.submissions.rows)).toEqual([32, 12, 22]));
    expect(load).toHaveBeenCalledTimes(2);
    expect(result.current.submissions.totals.needsGrading).toBe(3);
  });

  describe('live mode', () => {
    const poll = () => act(() => vi.advanceTimersByTimeAsync(5000));

    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const startLive = async () => {
      const { result } = renderHook(() => useGraderQueue({ courseId: 3 }));
      await act(() => vi.advanceTimersByTimeAsync(500));
      act(() => result.current.submissions.onLiveChange(true));
      await act(() => vi.advanceTimersByTimeAsync(0));
      return result;
    };
    const openFirst = async (result: Result) => {
      act(() => result.current.submissions.onOpen(result.current.submissions.rows[0]));
      await act(() => vi.advanceTimersByTimeAsync(0));
    };

    it('does not refresh the list until it is turned on', async () => {
      renderHook(() => useGraderQueue({ courseId: 3 }));
      await act(() => vi.advanceTimersByTimeAsync(20_000));
      expect(listGraderQueue).toHaveBeenCalledTimes(1);
    });

    it('asks for manual work only, and adds new rows without losing the open work or its draft', async () => {
      const result = await startLive();
      expect(listGraderQueue).toHaveBeenLastCalledWith(
        expect.objectContaining({ manualOnly: true, state: 'needs-grading' })
      );
      await openFirst(result);
      act(() => result.current.student?.actions.onDraftChange(120, 'grade', '7'));

      vi.mocked(listGraderQueue).mockResolvedValue(listOf([32, 12, 22]));
      await poll();
      expect(solutionIds(result.current.submissions.rows)).toEqual([32, 12, 22]);
      expect(result.current.submissions.totals.needsGrading).toBe(3);
      expect(result.current.student?.position).toBe('2 of 3');
      expect(result.current.student?.actions.gradeDrafts[120].grade).toBe('7');
    });

    it('shows the grade when someone else grades the open work', async () => {
      const result = await startLive();
      await openFirst(result);
      vi.mocked(getGraderQueueItem).mockResolvedValue(ok(detail(12, 9)));
      vi.mocked(listGraderQueue).mockResolvedValue(listOf([22]));
      await poll();
      expect(solutionIds(result.current.submissions.rows)).toEqual([22]);
      expect(result.current.student?.work?.studentId).toBe(1);
      expect(result.current.student?.details[12].attempts[0].grade).toBe(9);
      expect(itemOf(result, 2).latest.grade).toBe(9);
    });

    it('keeps the rows when a refresh fails, and recovers', async () => {
      const result = await startLive();
      vi.mocked(listGraderQueue).mockResolvedValueOnce(failed('Down'));
      await poll();
      expect(result.current.submissions.rows).toHaveLength(2);
      expect(result.current.submissions.error).toBeNull();
      vi.mocked(listGraderQueue).mockResolvedValue(listOf([32, 12, 22]));
      await poll();
      expect(result.current.submissions.rows).toHaveLength(3);
    });

    it('refreshes every row that was loaded, not just the first page', async () => {
      const ids = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i);
      vi.mocked(listGraderQueue).mockImplementation(({ cursor, limit = 50 }) => {
        const start = Number(cursor ?? 0);
        const page = listOf(ids(start + 1, Math.min(limit, 120 - start)));
        const end = start + page.data.items.length;
        return Promise.resolve(ok({ ...page.data, nextCursor: end < 120 ? String(end) : null }));
      });
      const result = await startLive();
      await act(async () => result.current.submissions.onLoadMore());
      await act(async () => result.current.submissions.onLoadMore());
      expect(result.current.submissions.rows).toHaveLength(120);
      await poll();
      expect(result.current.submissions.rows).toHaveLength(120);
      expect(result.current.submissions.hasMore).toBe(false);
    });
  });
});
