import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getGraderQueueItem,
  listGraderQueue,
  type GraderQueueDetailDto,
  type GraderQueueItemDto,
  type GraderQueueResponseDto,
} from '@/lib/api/grader-queue.api';
import { ok } from '@/test/api';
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
});
