import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAssignment, getAssignmentById, getAssignments } from '@/lib/api/assignments.api';
import { getCourseById, getCourseMembers, getCourses } from '@/lib/api/courses.api';
import { getSteps } from '@/lib/api/steps.api';
import { getSubmissions } from '@/lib/api/submissions.api';
import { getUsers } from '@/lib/api/users.api';
import { failed, ok } from '@/test/api';
import { CreateAssignmentModalContainer } from './CreateAssignmentModalContainer';
import TeacherCoursePage from './page';
import { AddStudentsModalContainer } from './students/AddStudentsModalContainer';

vi.mock('@/lib/api/assignments.api');
vi.mock('@/lib/api/courses.api');
vi.mock('@/lib/api/steps.api');
vi.mock('@/lib/api/submissions.api');
vi.mock('@/lib/api/users.api');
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
    vi.mocked(getCourseMembers).mockResolvedValue(ok([]));
    vi.mocked(getAssignments).mockResolvedValue(ok([{ id: 3, title: 'Sorting', visableToStudents: true }]));
    vi.mocked(getSteps).mockResolvedValue(ok([]));
    vi.mocked(getSubmissions).mockResolvedValue(ok([]));
  });

  it('shows the course and its assignments', async () => {
    render(<TeacherCoursePage />);
    expect((await screen.findAllByText(/Sorting/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Algorithms/).length).toBeGreaterThan(0);
    expect(getCourses).not.toHaveBeenCalled();
  });

  it('falls back to the course list when the course itself cannot be read', async () => {
    vi.mocked(getCourseById).mockResolvedValue(failed('Forbidden'));
    vi.mocked(getCourses).mockResolvedValue(
      ok([{ id: 1, title: 'From the list', semester: 'Fall', year: 2026, sequence_number: 1 }])
    );
    render(<TeacherCoursePage />);
    expect((await screen.findAllByText(/From the list/)).length).toBeGreaterThan(0);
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
  const user = (id: number, firstName: string, roles = ['STUDENT']) => ({
    id,
    firstName,
    lastName: 'Test',
    email: `${firstName.toLowerCase()}@test.local`,
    roles,
  });

  beforeEach(() => {
    vi.mocked(getUsers).mockResolvedValue(
      ok([user(1, 'Ana'), user(2, 'Enrolled'), user(3, 'Prof', ['TEACHER'])])
    );
  });

  it('loads students when opened, not before, and again on each opening', async () => {
    const { rerender } = render(modal(false));
    expect(getUsers).not.toHaveBeenCalled();
    rerender(modal(true));
    expect(await screen.findByText(/Ana Test/)).toBeTruthy();
    expect(screen.queryByText(/Enrolled Test/)).toBeNull();
    expect(screen.queryByText(/Prof Test/)).toBeNull();
    rerender(modal(false));
    rerender(modal(true));
    await screen.findByText(/Ana Test/);
    expect(getUsers).toHaveBeenCalledTimes(2);
  });

  it("shows the server's reason when students can't be loaded", async () => {
    vi.mocked(getUsers).mockResolvedValue(failed('No access'));
    render(modal(true));
    expect(await screen.findByText('No access')).toBeTruthy();
  });
});
