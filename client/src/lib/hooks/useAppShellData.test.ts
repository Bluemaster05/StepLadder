import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getProfile } from '@/lib/api/auth.api';
import {
  getArchivedCourseCount,
  getCourses,
  recordCourseVisit,
  type CourseResponseDto,
} from '@/lib/api/courses.api';
import { ok } from '@/test/api';
import { useAppShellData } from './useAppShellData';

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('next/navigation', () => {
  const router = { replace };
  return { useRouter: () => router };
});
vi.mock('@/lib/api/auth.api');
vi.mock('@/lib/api/courses.api');
vi.mock('@/lib/api/assignments.api');
vi.mock('@/lib/api/user-feedback.api');

const course = (id: number): CourseResponseDto => ({
  id,
  title: `Course ${id}`,
  createdAt: '2026-08-01T00:00:00.000Z',
  updatedAt: '2026-08-01T00:00:00.000Z',
  archivedAt: null,
  teacher_id: 5,
  role: 'TEACHER',
});
const COURSES = [course(1), course(2), course(3)];

const render = (pathname: string) => {
  const { result, rerender } = renderHook(({ path }) => useAppShellData(path), {
    initialProps: { path: pathname },
  });
  return {
    ids: () => result.current.userCourses.map((c) => c.id),
    go: (path: string) => rerender({ path }),
  };
};

describe('useAppShellData course order', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getProfile).mockRejectedValue(new Error('not needed here'));
    vi.mocked(getCourses).mockResolvedValue(ok(COURSES));
    vi.mocked(getArchivedCourseCount).mockResolvedValue(ok(0));
    vi.mocked(recordCourseVisit).mockResolvedValue(ok(undefined));
  });

  it('keeps the order from the server until a course is opened', async () => {
    const shell = render('/teacher/dashboard');
    await waitFor(() => expect(shell.ids()).toEqual([1, 2, 3]));
    expect(recordCourseVisit).not.toHaveBeenCalled();
  });

  it('moves each opened course to the top, recording it once', async () => {
    const shell = render('/teacher/dashboard');
    await waitFor(() => expect(shell.ids()).toEqual([1, 2, 3]));

    shell.go('/teacher/courses/3');
    await waitFor(() => expect(shell.ids()).toEqual([3, 1, 2]));
    shell.go('/teacher/courses/3/assignments/9');
    shell.go('/teacher/courses/2/students');
    await waitFor(() => expect(shell.ids()).toEqual([2, 3, 1]));

    expect(vi.mocked(recordCourseVisit).mock.calls).toEqual([[3], [2]]);
  });

  it('keeps the opened course on top when an older list arrives late', async () => {
    let deliver = () => {};
    vi.mocked(getCourses).mockReturnValue(
      new Promise((resolve) => {
        deliver = () => resolve(ok(COURSES));
      })
    );
    const shell = render('/teacher/courses/3');
    // Opened before the list arrived
    await act(async () => {});
    await act(async () => deliver());
    expect(shell.ids()).toEqual([3, 1, 2]);
  });

  it('leaves the order alone when the visit could not be saved', async () => {
    vi.mocked(recordCourseVisit).mockRejectedValue(new Error('offline'));
    const shell = render('/teacher/courses/3');
    await waitFor(() => expect(shell.ids()).toEqual([1, 2, 3]));
  });
});

describe('useAppShellData role check', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getCourses).mockResolvedValue(ok([]));
    vi.mocked(getArchivedCourseCount).mockResolvedValue(ok(0));
    vi.mocked(getProfile).mockResolvedValue(
      ok({ id: 1, email: 's@test.local', firstName: 'S', lastName: 'T', roles: ['STUDENT'] })
    );
  });

  it("sends an account out of a section its roles don't open", async () => {
    const { result } = renderHook(() => useAppShellData('/teacher/grading-runs'));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/not-found'));
    expect(result.current.isWrongSection).toBe(true);
  });

  it('leaves its own sections and shared pages alone', async () => {
    const { result, rerender } = renderHook(({ path }) => useAppShellData(path), {
      initialProps: { path: '/student/dashboard' },
    });
    await waitFor(() => expect(result.current.user.email).toBe('s@test.local'));
    rerender({ path: '/settings' });
    expect(result.current.isWrongSection).toBe(false);
    expect(replace).not.toHaveBeenCalled();
  });
});
