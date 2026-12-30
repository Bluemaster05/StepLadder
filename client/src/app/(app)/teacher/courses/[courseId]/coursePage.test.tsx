import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAssignment, getAssignmentById, getAssignments } from '@/lib/api/assignments.api';
import {
  getCourseById,
  getCourseMemberCounts,
  getCourseMute,
  getCourses,
  searchStudentCandidates,
  setCourseArchived,
} from '@/lib/api/courses.api';
import { getGraderQueueCounts } from '@/lib/api/grader-queue.api';
import { failed, ok } from '@/test/api';
import { CreateAssignmentModalContainer } from './CreateAssignmentModalContainer';
import TeacherCoursePage from './page';
import { AddStudentsModalContainer } from './students/AddStudentsModalContainer';

vi.mock('@/lib/api/assignments.api');
vi.mock('@/lib/api/courses.api');
vi.mock('@/lib/api/grader-queue.api');
vi.mock('next/navigation', () => ({
  useParams: () => ({ courseId: '1' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/teacher/courses/1',
}));

const noop = () => {};
const titleField = () => screen.getAllByRole<HTMLInputElement>('textbox')[0];

describe('TeacherCoursePage', () => {
  beforeEach(() => {
    vi.mocked(getCourseById).mockResolvedValue(
      ok({ id: 1, title: 'Algorithms', semester: 'Fall', year: 2026, sequence_number: 1, teacher_id: 5 })
    );
    vi.mocked(getCourseMemberCounts).mockResolvedValue(ok({ students: 42, teachingAssistants: 2 }));
    vi.mocked(getCourseMute).mockResolvedValue(ok({ muted: false }));
    vi.mocked(getAssignments).mockResolvedValue(ok([{ id: 3, title: 'Sorting', visableToStudents: true }]));
    vi.mocked(getGraderQueueCounts).mockResolvedValue(ok({ steps: [], needsGrading: 137 }));
  });

  it('shows the course and its assignments', async () => {
    render(<TeacherCoursePage />);
    expect((await screen.findAllByText(/Sorting/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Algorithms/).length).toBeGreaterThan(0);
    expect(getCourses).not.toHaveBeenCalled();
    expect(getGraderQueueCounts).toHaveBeenCalledWith({ courseId: 1 });
    expect(screen.getByText('137')).toBeTruthy();
    expect(screen.getByText('42')).toBeTruthy();
  });

  it('falls back to the course list when the course itself cannot be read', async () => {
    vi.mocked(getCourseById).mockResolvedValue(failed('Forbidden'));
    vi.mocked(getCourses).mockResolvedValue(
      ok([{ id: 1, title: 'From the list', semester: 'Fall', year: 2026, sequence_number: 1 }])
    );
    render(<TeacherCoursePage />);
    expect((await screen.findAllByText(/From the list/)).length).toBeGreaterThan(0);
  });

  it('shows an archived course as read-only and lets the teacher unarchive it', async () => {
    const archivedCourse = {
      id: 1,
      title: 'Algorithms',
      semester: 'Fall',
      year: 2026,
      sequence_number: 1,
      teacher_id: 5,
      archivedAt: '2026-12-01T00:00:00.000Z',
    };
    vi.mocked(getCourseById).mockResolvedValue(ok(archivedCourse));
    vi.mocked(setCourseArchived).mockResolvedValue(ok({ ...archivedCourse, archivedAt: null }));

    render(<TeacherCoursePage />);
    expect(await screen.findByText(/archived and read-only/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /create assignment/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /edit course/i })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: /unarchive course/i }));
    await waitFor(() => expect(setCourseArchived).toHaveBeenCalledWith(1, false));
    expect(await screen.findByRole('button', { name: /create assignment/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /edit course/i })).toBeTruthy();
  });
});

describe('CreateAssignmentModalContainer', () => {
  const modal = (isOpen: boolean, assignmentId: number | null = null) => (
    <CreateAssignmentModalContainer isOpen={isOpen} onClose={noop} courseId={1} assignmentId={assignmentId} />
  );

  it('forgets what was typed once it is closed', async () => {
    const { rerender, container } = render(modal(true));
    await userEvent.type(titleField(), 'Draft');
    expect(titleField().value).toBe('Draft');
    rerender(modal(false));
    expect(container.childElementCount).toBe(0);
    rerender(modal(true));
    expect(titleField().value).toBe('');
    expect(createAssignment).not.toHaveBeenCalled();
  });

  it('fills the form in from the assignment being edited', async () => {
    vi.mocked(getAssignmentById).mockResolvedValue(
      ok({ id: 9, title: 'Loops', due_date: '2026-10-01T12:00:00.000Z' })
    );
    render(modal(true, 9));
    await waitFor(() => expect(titleField().value).toBe('Loops'));
    expect(getAssignmentById).toHaveBeenCalledWith(9);
  });
});

describe('AddStudentsModalContainer', () => {
  const modal = (isOpen: boolean) => (
    <AddStudentsModalContainer isOpen={isOpen} onClose={noop} courseId={1} enrolledUserIds={[2]} />
  );
  const user = (id: number, firstName: string) => ({
    id,
    firstName,
    lastName: 'Test',
    email: `${firstName.toLowerCase()}@test.local`,
  });
  const searchBox = () => screen.getByPlaceholderText<HTMLInputElement>(/Search students/);

  beforeEach(() => {
    vi.mocked(searchStudentCandidates).mockResolvedValue(
      ok({ items: [user(1, 'Ana'), user(2, 'Enrolled')], hasMore: false })
    );
  });

  it('searches once there is enough to search on, and starts empty on each opening', async () => {
    const { rerender } = render(modal(true));
    await userEvent.type(searchBox(), 'T');
    expect(screen.queryByText(/Ana Test/)).toBeNull();
    await userEvent.type(searchBox(), 'est');
    expect(await screen.findByText(/Ana Test/)).toBeTruthy();
    expect(screen.queryByText(/Enrolled Test/)).toBeNull();
    // One request for the finished word, not one per letter
    expect(searchStudentCandidates).toHaveBeenCalledTimes(1);
    expect(searchStudentCandidates).toHaveBeenCalledWith(1, 'Test');
    rerender(modal(false));
    rerender(modal(true));
    expect(searchBox().value).toBe('');
    expect(screen.queryByText(/Ana Test/)).toBeNull();
  });

  it("shows the server's reason when the search fails", async () => {
    vi.mocked(searchStudentCandidates).mockResolvedValue(failed('No access'));
    render(modal(true));
    await userEvent.type(searchBox(), 'Ana');
    expect(await screen.findByText('No access')).toBeTruthy();
  });
});
