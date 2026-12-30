import { act, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listJobs, runJobNow } from '@/lib/api/admin-jobs.api';
import { getAssignmentById, getAssignments, updateAssignment } from '@/lib/api/assignments.api';
import { getProfile, logout } from '@/lib/api/auth.api';
import { getCourseById, getCourseMemberCounts, getCourseMute } from '@/lib/api/courses.api';
import { getGraderQueueCounts } from '@/lib/api/grader-queue.api';
import { useLogout } from '@/lib/hooks/useLogout';
import { failed, ok } from '@/test/api';
import { renderWithSnackbars } from '@/test/snackbars';
import { DashboardRedirect } from './(app)/RedirectContainers';
import { CreateAssignmentModalContainer } from './(app)/teacher/courses/[courseId]/CreateAssignmentModalContainer';
import TeacherCoursePage from './(app)/teacher/courses/[courseId]/page';
import AdminJobsPage from './(app)/teacher/jobs/page';

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('next/navigation', () => {
  const router = { push: vi.fn(), replace };
  return { useRouter: () => router, useParams: () => ({ courseId: '1' }), usePathname: () => '/' };
});
vi.mock('@/lib/api/admin-jobs.api');
vi.mock('@/lib/api/assignments.api');
vi.mock('@/lib/api/auth.api');
vi.mock('@/lib/api/courses.api');
vi.mock('@/lib/api/grader-queue.api');

const retry = () => userEvent.click(screen.getByRole('button', { name: 'Try again' }));

describe('when the server fails', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("a course page doesn't claim there are no assignments, and can try again", async () => {
    vi.mocked(getCourseById).mockResolvedValue(ok({ id: 1, title: 'Algorithms' }));
    vi.mocked(getCourseMemberCounts).mockResolvedValue(failed('Down'));
    vi.mocked(getCourseMute).mockResolvedValue(ok({ muted: false }));
    vi.mocked(getGraderQueueCounts).mockResolvedValue(failed('Down'));
    vi.mocked(getAssignments).mockResolvedValue(failed('Failed to fetch assignments'));
    renderWithSnackbars(<TeacherCoursePage />);

    expect((await screen.findByRole('alert')).textContent).toContain('Failed to fetch assignments');
    expect(screen.queryByText(/no assignments/i)).toBeNull();
    // Unknown counts aren't zeros
    expect(screen.queryByText('All caught up')).toBeNull();

    vi.mocked(getAssignments).mockResolvedValue(ok([{ id: 3, title: 'Sorting', visableToStudents: true }]));
    await retry();
    expect((await screen.findAllByText(/Sorting/)).length).toBeGreaterThan(0);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it("an assignment that didn't load can't be saved over with a blank form", async () => {
    vi.mocked(getAssignmentById).mockResolvedValue(failed('Failed to fetch assignment'));
    renderWithSnackbars(<CreateAssignmentModalContainer isOpen onClose={vi.fn()} courseId={1} assignmentId={3} />);
    expect(await screen.findByText('Failed to fetch assignment')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();

    vi.mocked(getAssignmentById).mockResolvedValue(ok({ id: 3, title: 'Sorting' }));
    await retry();
    expect((await screen.findAllByRole<HTMLInputElement>('textbox'))[0].value).toBe('Sorting');
    expect(updateAssignment).not.toHaveBeenCalled();
  });

  it('/dashboard says so instead of guessing the role', async () => {
    vi.mocked(getProfile).mockResolvedValue(failed('Failed to fetch profile'));
    renderWithSnackbars(<DashboardRedirect />);
    expect(await screen.findByText('Failed to fetch profile')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();

    vi.mocked(getProfile).mockResolvedValue(ok({ roles: ['TEACHER'] }));
    await retry();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/teacher/dashboard'));
  });

  it('a list stays up when an action on it fails, and trying again clears the error', async () => {
    const job = { key: 'prune', name: 'Prune logs', enabled: true, everyMinutes: 60, nextRunAt: new Date().toISOString() };
    vi.mocked(getProfile).mockResolvedValue(ok({ roles: ['PLATFORM_ADMIN'] }));
    vi.mocked(listJobs).mockResolvedValue(ok([job]));
    vi.mocked(runJobNow).mockResolvedValue(failed('The server is restarting'));
    renderWithSnackbars(<AdminJobsPage />);
    const run = async () => {
      await userEvent.click(await screen.findByRole('button', { name: /^run now/i }));
      await userEvent.click(screen.getByRole('button', { name: /confirm/i }));
    };
    await run();
    expect((await screen.findByRole('alert')).textContent).toContain('The server is restarting');
    expect(screen.getByText('Prune logs')).toBeTruthy();

    vi.mocked(runJobNow).mockResolvedValue(ok(undefined));
    await run();
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it("signing out doesn't pretend it worked", async () => {
    vi.mocked(logout).mockResolvedValue(failed('Logout failed'));
    renderWithSnackbars(null);
    const { result } = renderHook(() => useLogout());
    await act(() => result.current());
    expect(screen.getByRole('alert').textContent).toContain('Logout failed');
  });
});
