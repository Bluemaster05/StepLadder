import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAssignmentById, type AssignmentResponseDto } from '@/lib/api/assignments.api';
import { getStepProgress, getSteps, type StepResponseDto } from '@/lib/api/steps.api';
import { deferred, failed, ok } from '@/test/api';
import { useAssignmentSteps } from './useAssignmentSteps';

vi.mock('@/lib/api/assignments.api');
vi.mock('@/lib/api/steps.api');

const step = (id: number, order: number) => ({ id, order, title: `Step ${order}` });

describe('useAssignmentSteps', () => {
  beforeEach(() => {
    vi.mocked(getAssignmentById).mockImplementation(async (id) =>
      ok({ id, title: `Assignment ${id}`, stepProgressionMode: 'SEQUENTIAL' })
    );
    vi.mocked(getSteps).mockResolvedValue(ok([step(12, 2), step(11, 1), step(13, 3)]));
    vi.mocked(getStepProgress).mockResolvedValue(
      ok({
        steps: [
          { stepId: 11, isComplete: true, isUnlocked: true },
          { stepId: 12, isComplete: false, isUnlocked: true },
        ],
      })
    );
  });

  it('loads the steps in order and opens the one to work on', async () => {
    const { result } = renderHook(() => useAssignmentSteps(1));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.assignment?.id).toBe(1);
    expect(result.current.steps.map((s) => [s.id, s.isComplete, s.isUnlocked])).toEqual([
      [11, true, true],
      [12, false, true],
      [13, false, false],
    ]);
    expect([...result.current.expandedStepIds]).toEqual([12]);
  });

  it('shows loading during a reload, which ends once the new data is in', async () => {
    const { result } = renderHook(() => useAssignmentSteps(1));
    await waitFor(() => expect(result.current.loading).toBe(false));

    const steps = deferred<Awaited<ReturnType<typeof getSteps>>>();
    vi.mocked(getSteps).mockReturnValue(steps.promise);
    let reloaded: Promise<void> = Promise.resolve();
    act(() => {
      reloaded = result.current.reload();
    });
    expect(result.current.loading).toBe(true);
    await act(async () => {
      steps.resolve(ok<StepResponseDto[]>([step(20, 1)]));
      await reloaded;
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.steps.map((s) => s.id)).toEqual([20]);
  });

  it('keeps what is on screen when a reload fails', async () => {
    const { result } = renderHook(() => useAssignmentSteps(1));
    await waitFor(() => expect(result.current.steps).toHaveLength(3));
    vi.mocked(getSteps).mockResolvedValue(failed('Down'));
    await act(() => result.current.reload());
    expect(result.current.steps).toHaveLength(3);
    expect(result.current.loading).toBe(false);
  });

  it('keeps the newest of two reloads when the older one answers first', async () => {
    const { result } = renderHook(() => useAssignmentSteps(1));
    await waitFor(() => expect(result.current.loading).toBe(false));

    const older = deferred<Awaited<ReturnType<typeof getSteps>>>();
    const newer = deferred<Awaited<ReturnType<typeof getSteps>>>();
    vi.mocked(getSteps).mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
    let reloads: Promise<void>[] = [];
    act(() => {
      reloads = [result.current.reload(), result.current.reload()];
    });
    await act(async () => {
      older.resolve(ok<StepResponseDto[]>([step(30, 1)]));
      await reloads[0];
    });
    // Still waiting on the newer one
    expect(result.current.loading).toBe(true);
    expect(result.current.steps).toHaveLength(3);
    await act(async () => {
      newer.resolve(ok<StepResponseDto[]>([step(40, 1)]));
      await reloads[1];
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.steps.map((s) => s.id)).toEqual([40]);
  });

  it('ignores a slow reload once a newer one is in', async () => {
    const { result } = renderHook(() => useAssignmentSteps(1));
    await waitFor(() => expect(result.current.loading).toBe(false));

    const slow = deferred<Awaited<ReturnType<typeof getSteps>>>();
    vi.mocked(getSteps).mockReturnValueOnce(slow.promise);
    let late: Promise<void> = Promise.resolve();
    act(() => {
      late = result.current.reload();
    });
    vi.mocked(getSteps).mockResolvedValue(ok([step(40, 1)]));
    await act(() => result.current.reload());
    await act(async () => {
      slow.resolve(ok<StepResponseDto[]>([step(30, 1)]));
      await late;
    });
    expect(result.current.steps.map((s) => s.id)).toEqual([40]);
  });

  it('ignores a slow reload of an assignment that is no longer shown', async () => {
    const { result, rerender } = renderHook(({ id }) => useAssignmentSteps(id), {
      initialProps: { id: 1 },
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    const slow = deferred<Awaited<ReturnType<typeof getSteps>>>();
    vi.mocked(getSteps).mockReturnValueOnce(slow.promise);
    let late: Promise<void> = Promise.resolve();
    act(() => {
      late = result.current.reload();
    });
    rerender({ id: 2 });
    await waitFor(() => expect(result.current.assignment?.id).toBe(2));
    await act(async () => {
      slow.resolve(ok<StepResponseDto[]>([step(30, 1)]));
      await late;
    });
    expect(result.current.assignment?.id).toBe(2);
    expect(result.current.steps).toHaveLength(3);
  });

  it('works without step progress', async () => {
    vi.mocked(getStepProgress).mockRejectedValue(new Error('403'));
    const { result } = renderHook(() => useAssignmentSteps(1));
    await waitFor(() => expect(result.current.steps).toHaveLength(3));
    // Sequential: only the first is known to be open
    expect(result.current.steps.map((s) => s.isUnlocked)).toEqual([true, false, false]);
  });

  it('ignores a slow answer for an assignment that is no longer shown', async () => {
    const slow = deferred<Awaited<ReturnType<typeof getAssignmentById>>>();
    vi.mocked(getAssignmentById).mockImplementation((id) =>
      id === 1 ? slow.promise : Promise.resolve(ok({ id, title: 'Second' }))
    );
    const { result, rerender } = renderHook(({ id }) => useAssignmentSteps(id), {
      initialProps: { id: 1 },
    });
    rerender({ id: 2 });
    await waitFor(() => expect(result.current.assignment?.id).toBe(2));
    await act(async () => slow.resolve(ok<AssignmentResponseDto>({ id: 1, title: 'First' })));
    expect(result.current.assignment?.id).toBe(2);
  });
});
