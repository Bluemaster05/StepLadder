import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addMemberToCourse,
  getCourses,
  inviteStudentsByEmail,
  searchStudentCandidates,
} from '@/lib/api/courses.api';
import { getTeacherPeople } from '@/lib/api/teacher-overview.api';
import { ok } from '@/test/api';
import { renderWithSnackbars } from '@/test/snackbars';
import TeacherStudentsOverviewPage from './page';

vi.mock('@/lib/api/courses.api');
vi.mock('@/lib/api/teacher-overview.api');

const courses = [
  { id: 1, title: 'Algorithms', semester: 'Fall', year: 2026, role: 'TEACHER' },
  { id: 2, title: 'Databases', semester: 'Fall', year: 2026, role: 'TEACHER' },
  { id: 3, title: 'Compilers', semester: 'Fall', year: 2026, role: 'TEACHING_ASSISTANT' },
];

const ada = {
  userId: 10,
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@school.edu',
  roles: ['STUDENT'],
  createdAt: '2026-09-01T00:00:00.000Z',
  enrollments: [{ membershipId: 101, courseId: 1, role: 'STUDENT', joinedAt: '2026-09-01T00:00:00.000Z' }],
};

const graceCandidate = {
  id: 20,
  firstName: 'Grace',
  lastName: 'Hopper',
  email: 'grace@school.edu',
};

describe('TeacherStudentsOverviewPage invite and add flow', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getCourses).mockResolvedValue(ok(courses));
    vi.mocked(getTeacherPeople).mockResolvedValue(ok({ people: [ada], invites: [] }));
  });

  it('requires selecting a taught course before inviting or searching, and refreshes counts after inviting', async () => {
    const user = userEvent.setup();
    vi.mocked(inviteStudentsByEmail).mockResolvedValue(
      ok([{ email: 'new@school.edu', status: 'INVITED' }])
    );

    renderWithSnackbars(<TeacherStudentsOverviewPage />);

    const openBtn = await screen.findByRole('button', { name: '+ Add or invite students' });
    await user.click(openBtn);

    const dialog = screen.getByRole('dialog');
    const coursePicker = within(dialog).getByRole('combobox', { name: 'Course' });
    const searchInput = within(dialog).getByPlaceholderText(/Search students/i);
    const inviteInput = within(dialog).getByLabelText(/Invite by email/i);
    const inviteButton = within(dialog).getByRole('button', { name: 'Invite' });

    // Nothing selected yet: search and invite submit are disabled
    expect((searchInput as HTMLInputElement).disabled).toBe(true);
    await user.type(inviteInput, 'new@school.edu');
    expect((inviteButton as HTMLButtonElement).disabled).toBe(true);
    expect(inviteStudentsByEmail).not.toHaveBeenCalled();

    // Course picker lists only courses the user teaches (not TA courses)
    await user.click(coursePicker);
    const listbox = within(dialog).getByRole('listbox', { name: 'Course' });
    expect(within(listbox).getByText('Algorithms · Fall 2026')).toBeTruthy();
    expect(within(listbox).getByText('Databases · Fall 2026')).toBeTruthy();
    expect(within(listbox).queryByText(/Compilers/)).toBeNull();

    // Pressing Escape while the dropdown is open closes only the dropdown, not the modal
    await user.keyboard('{Escape}');
    expect(within(dialog).queryByRole('listbox', { name: 'Course' })).toBeNull();
    expect(screen.getByRole('dialog')).toBeTruthy();

    // Select Databases and invite
    await user.click(coursePicker);
    await user.click(within(dialog).getByRole('option', { name: 'Databases · Fall 2026' }));

    expect((searchInput as HTMLInputElement).disabled).toBe(false);
    expect((inviteButton as HTMLButtonElement).disabled).toBe(false);

    vi.mocked(getTeacherPeople).mockResolvedValue(
      ok({ people: [ada], invites: [{ courseId: 2, count: 1 }] })
    );

    await user.click(inviteButton);

    await waitFor(() =>
      expect(inviteStudentsByEmail).toHaveBeenCalledWith(2, ['new@school.edu'])
    );
    expect(await within(dialog).findByText('Invited')).toBeTruthy();
    expect((inviteInput as HTMLTextAreaElement).value).toBe('');

    // Switching courses clears the previous course's invite results
    await user.click(coursePicker);
    await user.click(within(dialog).getByRole('option', { name: 'Algorithms · Fall 2026' }));
    expect(within(dialog).queryByText('Invited')).toBeNull();

    // Pressing Escape now closes the modal, and page reflects the updated pending invite count
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText(/1 pending/)).toBeTruthy();
  });

  it('searches and adds an existing student to the chosen course while excluding enrolled members', async () => {
    const user = userEvent.setup();
    vi.mocked(searchStudentCandidates).mockResolvedValue(
      ok({
        items: [
          { id: 10, firstName: 'Ada', lastName: 'Lovelace', email: 'ada@school.edu' },
          graceCandidate,
        ],
        hasMore: false,
      })
    );
    vi.mocked(addMemberToCourse).mockResolvedValue(
      ok({ id: 202, role: 'STUDENT', user: graceCandidate })
    );

    renderWithSnackbars(<TeacherStudentsOverviewPage />);

    await user.click(await screen.findByRole('button', { name: '+ Add or invite students' }));
    const dialog = screen.getByRole('dialog');

    await user.click(within(dialog).getByRole('combobox', { name: 'Course' }));
    await user.click(within(dialog).getByRole('option', { name: 'Algorithms · Fall 2026' }));

    await user.type(within(dialog).getByPlaceholderText(/Search students/i), 'school');

    expect(await within(dialog).findByText('Grace Hopper')).toBeTruthy();
    // Ada is already enrolled in Algorithms so she is omitted
    expect(within(dialog).queryByText('Ada Lovelace')).toBeNull();
    expect(searchStudentCandidates).toHaveBeenCalledWith(1, 'school');

    await user.click(within(dialog).getByRole('button', { name: '+ Add to class' }));
    await waitFor(() =>
      expect(addMemberToCourse).toHaveBeenCalledWith(1, { userId: 20, role: 'STUDENT' })
    );
    expect(within(dialog).queryByText('Grace Hopper')).toBeNull();
  });

  it('pre-selects the filtered course when it is taught, and leaves blank for TA filters', async () => {
    const user = userEvent.setup();
    renderWithSnackbars(<TeacherStudentsOverviewPage />);

    await screen.findByRole('button', { name: '+ Add or invite students' });

    // Filter to a TA course -> modal opens with no course selected
    const courseFilter = screen.getByRole('combobox', { name: 'Filter by course' });
    await user.click(courseFilter);
    await user.click(screen.getByRole('option', { name: 'Compilers · Fall 2026' }));

    await user.click(screen.getByRole('button', { name: '+ Add or invite students' }));
    let dialog = screen.getByRole('dialog');
    expect(
      (within(dialog).getByRole('combobox', { name: 'Course' }) as HTMLInputElement).value
    ).toBe('');
    await user.click(within(dialog).getByRole('button', { name: 'Close add students dialog' }));

    // Filter to a taught course -> modal opens with that course selected
    await user.click(courseFilter);
    await user.click(screen.getByRole('option', { name: 'Databases · Fall 2026' }));

    await user.click(screen.getByRole('button', { name: '+ Add or invite students' }));
    dialog = screen.getByRole('dialog');
    expect(
      (within(dialog).getByRole('combobox', { name: 'Course' }) as HTMLInputElement).value
    ).toBe('Databases · Fall 2026');
  });

  it('hides the invite button when the user is only a TA', async () => {
    vi.mocked(getCourses).mockResolvedValue(
      ok([{ id: 3, title: 'Compilers', semester: 'Fall', year: 2026, role: 'TEACHING_ASSISTANT' }])
    );

    renderWithSnackbars(<TeacherStudentsOverviewPage />);

    expect(await screen.findByText('Compilers')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '+ Add or invite students' })).toBeNull();
  });
});
