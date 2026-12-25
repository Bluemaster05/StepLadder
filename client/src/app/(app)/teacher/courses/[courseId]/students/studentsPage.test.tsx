import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  exportCourseGrades,
  getCourseById,
  getCourseInvites,
  getCourseMembers,
  type GradesFile,
} from '@/lib/api/courses.api';
import type { ApiResponse } from '@/lib/api/types/ApiResponse.type';
import { dismissAllNotifications, getNotifications } from '@/lib/notifications';
import { saveFile } from '@/lib/saveFile';
import { deferred, failed, ok } from '@/test/api';
import TeacherCourseStudentsPage from './page';

vi.mock('@/lib/api/courses.api');
vi.mock('@/lib/saveFile');
vi.mock('next/navigation', () => ({
  useParams: () => ({ courseId: '1' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/teacher/courses/1/students',
}));

const member = {
  id: 11,
  role: 'STUDENT',
  user: { id: 7, email: 'ann@test.local', firstName: 'Ann', lastName: 'Adams' },
};
const exportButton = () => screen.getByRole<HTMLButtonElement>('button', { name: /^export/i });

describe('exporting grades from the roster', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dismissAllNotifications();
    vi.mocked(getCourseById).mockResolvedValue(ok({ id: 1, title: 'Algorithms' }));
    vi.mocked(getCourseMembers).mockResolvedValue(ok([member]));
    vi.mocked(getCourseInvites).mockResolvedValue(ok([]));
  });

  it('saves the file, and waits for it before exporting again', async () => {
    const { promise, resolve } = deferred<ApiResponse<GradesFile>>();
    vi.mocked(exportCourseGrades).mockReturnValue(promise);
    render(<TeacherCourseStudentsPage />);
    await waitFor(() => expect(exportButton().disabled).toBe(false));

    await userEvent.click(exportButton());
    expect(exportCourseGrades).toHaveBeenCalledWith(1);
    expect(exportButton().disabled).toBe(true);

    const file = new Blob(['Last name']);
    resolve(ok({ file, fileName: 'Algorithms grades.csv' }));
    await waitFor(() => expect(saveFile).toHaveBeenCalledWith(file, 'Algorithms grades.csv'));
    expect(exportButton().disabled).toBe(false);
  });

  it('says why when it fails', async () => {
    vi.mocked(exportCourseGrades).mockResolvedValue(failed('Course not found'));
    render(<TeacherCourseStudentsPage />);
    await waitFor(() => expect(exportButton().disabled).toBe(false));

    await userEvent.click(exportButton());
    await waitFor(() =>
      expect(getNotifications()).toMatchObject([{ tone: 'error', details: ['Course not found'] }])
    );
    expect(saveFile).not.toHaveBeenCalled();
  });

  it('is off while the course has no students', async () => {
    vi.mocked(getCourseMembers).mockResolvedValue(ok([]));
    render(<TeacherCourseStudentsPage />);
    await screen.findByText(/No one is enrolled yet/);
    expect(exportButton().disabled).toBe(true);
  });
});
