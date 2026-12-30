import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getGraderQueueItem,
  listGraderQueue,
  type GraderQueueDetailDto,
  type GraderQueueItemDto,
  type GraderQueueResponseDto,
} from '@/lib/api/grader-queue.api';
import { updateSubmission } from '@/lib/api/submissions.api';
import { failed, ok } from '@/test/api';
import { prefetchable } from '@/lib/api/sharedRequest';
import { useGraderQueue } from './useGraderQueue';

vi.mock('@/lib/api/grader-queue.api');
vi.mock('@/lib/api/steps.api');
vi.mock('@/lib/api/submissions.api');

const row = (id: number) =>
  ({
    solutionId: id,
    studentName: `Student ${id}`,
    latest: { id: id * 10, grade: null, status: 'AWAITING_REVIEW' },
  }) as GraderQueueItemDto;
const detail = (id: number) =>
  ({
    item: row(id),
    step: { id: 1, order: 1 },
    attempts: [{ id: id * 10, grade: null, status: 'AWAITING_REVIEW', content: `Answer ${id}` }],
    studentSteps: [],
  }) as unknown as GraderQueueDetailDto;

describe('useGraderQueue', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(listGraderQueue).mockResolvedValue(
      ok({
        items: [row(1), row(2)],
        nextCursor: null,
        totals: { needsGrading: 2, graded: 0 },
        first: detail(1),
      })
    );
    vi.mocked(getGraderQueueItem).mockImplementation((id) => Promise.resolve(ok(detail(id))));
  });

  it('opens the first row with the list, and asks for the others when they are opened', async () => {
    const { result } = renderHook(() => useGraderQueue({ courseId: 3 }));
    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(listGraderQueue).toHaveBeenCalledWith(expect.objectContaining({ courseId: 3, openFirst: true }));
    expect(result.current.selected?.solutionId).toBe(1);
    expect(result.current.detail?.attempts.map((a) => a.content)).toEqual(['Answer 1']);
    expect(getGraderQueueItem).not.toHaveBeenCalled();

    act(() => result.current.onSelect(1));
    await waitFor(() => expect(result.current.detail?.attempts.map((a) => a.content)).toEqual(['Answer 2']));
    act(() => result.current.onSelect(0));
    // Going back asks again: the student may have handed in more since
    await waitFor(() => expect(getGraderQueueItem).toHaveBeenLastCalledWith(1));
    expect(vi.mocked(getGraderQueueItem).mock.calls).toEqual([[2], [1]]);
  });

  it('adds what came in since the list was fetched ahead, and keeps the open row open', async () => {
    const answer = (ids: number[]) =>
      ok({
        items: ids.map(row),
        nextCursor: null,
        totals: { needsGrading: ids.length, graded: 0 },
        first: detail(ids[0]),
      });
    const load = vi.fn().mockResolvedValueOnce(answer([1, 2])).mockResolvedValue(answer([3, 1, 2]));
    const list = prefetchable<Parameters<typeof listGraderQueue>, GraderQueueResponseDto>(load);
    vi.mocked(listGraderQueue).mockImplementation(list);
    const query = { courseId: 3, state: 'needs-grading', sort: 'recent', limit: 50, openFirst: true } as const;
    list.prefetch(query);
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));

    const { result } = renderHook(() => useGraderQueue({ courseId: 3 }));
    await waitFor(() => expect(result.current.rows.map((r) => r.solutionId)).toEqual([3, 1, 2]));
    expect(load).toHaveBeenCalledTimes(2);
    expect(result.current.selected?.solutionId).toBe(1);
    expect(result.current.selectedIndex).toBe(1);
    expect(result.current.totals.needsGrading).toBe(3);
    // It came with the list, so it isn't asked for again
    expect(getGraderQueueItem).not.toHaveBeenCalled();
  });

  describe('live mode', () => {
    const listOf = (ids: number[]) =>
      ok<GraderQueueResponseDto>({
        items: ids.map(row),
        nextCursor: null,
        totals: { needsGrading: ids.length, graded: 0 },
        first: detail(ids[0] ?? 1),
      });
    const poll = () => act(() => vi.advanceTimersByTimeAsync(5000));

    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const startLive = async () => {
      const view = renderHook(() => useGraderQueue({ courseId: 3 }));
      await act(() => vi.advanceTimersByTimeAsync(500));
      act(() => view.result.current.onLiveChange(true));
      await act(() => vi.advanceTimersByTimeAsync(0));
      return view.result;
    };

    it('does not refresh the list until it is turned on', async () => {
      renderHook(() => useGraderQueue({ courseId: 3 }));
      await act(() => vi.advanceTimersByTimeAsync(20_000));
      expect(listGraderQueue).toHaveBeenCalledTimes(1);
    });

    it('asks for manual work only, and adds new rows without moving the open one or its draft', async () => {
      const result = await startLive();
      expect(listGraderQueue).toHaveBeenLastCalledWith(
        expect.objectContaining({ manualOnly: true, state: 'needs-grading' })
      );
      act(() => result.current.onDraftChange(10, 'grade', '7'));

      vi.mocked(listGraderQueue).mockResolvedValue(listOf([3, 1, 2]));
      await poll();
      expect(result.current.rows.map((r) => r.solutionId)).toEqual([3, 1, 2]);
      expect(result.current.totals.needsGrading).toBe(3);
      expect(result.current.selected?.solutionId).toBe(1);
      expect(result.current.gradeDrafts[10].grade).toBe('7');
    });

    it('opens the first submission to come in when nothing was waiting', async () => {
      vi.mocked(listGraderQueue).mockResolvedValue(ok({ ...listOf([]).data, first: null }));
      const result = await startLive();
      expect(result.current.selected).toBeNull();

      vi.mocked(listGraderQueue).mockResolvedValue(listOf([4]));
      await poll();
      expect(result.current.selected?.solutionId).toBe(4);
      expect(result.current.detail?.attempts[0].content).toBe('Answer 4');
    });

    it('keeps the open work open when someone else grades it', async () => {
      const result = await startLive();
      const graded = detail(1);
      graded.item.latest.grade = 9;
      graded.attempts[0].grade = 9;
      vi.mocked(getGraderQueueItem).mockResolvedValue(ok(graded));
      vi.mocked(listGraderQueue).mockResolvedValue(listOf([2]));
      await poll();
      expect(result.current.rows.map((r) => r.solutionId)).toEqual([2]);
      expect(result.current.selected?.solutionId).toBe(1);
      expect(result.current.detail?.attempts[0].grade).toBe(9);
    });

    it('moves on to the next student after a grade is saved', async () => {
      const result = await startLive();
      vi.mocked(updateSubmission).mockResolvedValue(ok({ id: 10, grade: 7, status: 'GRADED' }));
      act(() => result.current.onDraftChange(10, 'grade', '7'));
      await act(async () => result.current.onSaveGrade(10));
      expect(result.current.selected?.solutionId).toBe(2);

      vi.mocked(listGraderQueue).mockResolvedValue(listOf([3, 2]));
      await poll();
      await poll();
      expect(result.current.rows.map((r) => r.solutionId)).toEqual([3, 2]);
      expect(result.current.selected?.solutionId).toBe(2);
      expect(result.current.totals).toEqual({ needsGrading: 2, graded: 0 });
    });

    it('keeps the rows when a refresh fails, and recovers', async () => {
      const result = await startLive();
      vi.mocked(listGraderQueue).mockResolvedValueOnce(failed('Down'));
      await poll();
      expect(result.current.rows).toHaveLength(2);
      expect(result.current.error).toBeNull();
      vi.mocked(listGraderQueue).mockResolvedValue(listOf([3, 1, 2]));
      await poll();
      expect(result.current.rows).toHaveLength(3);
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
      await act(async () => result.current.onLoadMore());
      await act(async () => result.current.onLoadMore());
      expect(result.current.rows).toHaveLength(120);
      await poll();
      expect(result.current.rows).toHaveLength(120);
      expect(result.current.hasMore).toBe(false);
    });
  });
});
