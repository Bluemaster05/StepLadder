import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAssignmentById } from '@/lib/api/assignments.api';
import { getCourseById } from '@/lib/api/courses.api';
import { ok } from '@/test/api';
import { useAssignmentRouteGuard, useCourseRouteGuard } from './useCourseRouteGuard';

const route = vi.hoisted(() => ({
  replace: vi.fn(),
  params: {} as Record<string, string>,
  pathname: '',
}));
vi.mock('next/navigation', () => {
  const router = { replace: route.replace };
  return {
    useRouter: () => router,
    useParams: () => route.params,
    usePathname: () => route.pathname,
  };
});
vi.mock('@/lib/api/courses.api');
vi.mock('@/lib/api/assignments.api');

const refused = (code: string) => ({
  success: false as const,
  data: null,
  error: { message: 'No', code },
});

const open = (pathname: string, params: Record<string, string>) => {
  route.pathname = pathname;
  route.params = params;
};

describe('useCourseRouteGuard', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('shows a course to someone with that role in it', async () => {
    open('/teacher/courses/1', { courseId: '1' });
    vi.mocked(getCourseById).mockResolvedValue(ok({ id: 1, role: 'TEACHER' }));
    const { result } = renderHook(() => useCourseRouteGuard('teacher'));
    expect(result.current).toBe('checking');
    await waitFor(() => expect(result.current).toBe('allowed'));
    expect(route.replace).not.toHaveBeenCalled();
  });

  it.each(['403', '404'])("sends a course the API answers %s for to not-found", async (code) => {
    open('/teacher/courses/1', { courseId: '1' });
    vi.mocked(getCourseById).mockResolvedValue(refused(code));
    const { result } = renderHook(() => useCourseRouteGuard('teacher'));
    await waitFor(() => expect(route.replace).toHaveBeenCalledWith('/not-found'));
    expect(result.current).toBe('denied');
  });

  it('sends a bad id to not-found without asking the API', async () => {
    open('/teacher/courses/abc', { courseId: 'abc' });
    const { result } = renderHook(() => useCourseRouteGuard('teacher'));
    // Known from the URL, so the page never mounts
    expect(result.current).toBe('denied');
    await waitFor(() => expect(route.replace).toHaveBeenCalledWith('/not-found'));
    expect(getCourseById).not.toHaveBeenCalled();
  });

  it('sends someone with another role to their own version of the page', async () => {
    open('/ta/courses/5/assignments/8/grader', { courseId: '5', assignmentId: '8' });
    vi.mocked(getCourseById).mockResolvedValue(ok({ id: 5, role: 'STUDENT' }));
    renderHook(() => useCourseRouteGuard('ta'));
    await waitFor(() =>
      expect(route.replace).toHaveBeenCalledWith('/student/courses/5/assignments/8')
    );
  });

  it('still shows the page when the API is down', async () => {
    open('/teacher/courses/1', { courseId: '1' });
    vi.mocked(getCourseById).mockResolvedValue(refused('0'));
    const { result } = renderHook(() => useCourseRouteGuard('teacher'));
    await waitFor(() => expect(result.current).toBe('allowed'));
  });

  it("moves an assignment to its own course's URL", async () => {
    open('/teacher/courses/1/assignments/8/grader', { courseId: '1', assignmentId: '8' });
    vi.mocked(getAssignmentById).mockResolvedValue(ok({ id: 8, course: { id: 5 } }));
    renderHook(() => useAssignmentRouteGuard());
    await waitFor(() =>
      expect(route.replace).toHaveBeenCalledWith('/teacher/courses/5/assignments/8/grader')
    );
  });
});
