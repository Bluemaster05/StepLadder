import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StudentDashboardView } from './StudentDashboardView';
import { dueCountdown, type StudentAssignment } from './types';

const today = new Date(2026, 11, 24, 15);
const dueOn = (day: number, hour = 9) => new Date(2026, 11, day, hour).toISOString();

const assignment = (id: number, dueDate: string | null): StudentAssignment => ({
  id,
  title: `Assignment ${id}`,
  courseId: 1,
  courseTitle: 'Web Services',
  courseRole: 'student',
  dueDate,
  status: 'in-progress',
});

describe('dueCountdown', () => {
  it('counts calendar days, not 24-hour periods', () => {
    expect(dueCountdown(dueOn(25, 0), today)).toBe('Due tomorrow');
    expect(dueCountdown(dueOn(26, 23), today)).toBe('Due in 2 days');
    expect(dueCountdown(new Date(2027, 0, 3).toISOString(), today)).toBe('Due in 10 days');
  });

  it('is left out for today, overdue and undated work', () => {
    expect(dueCountdown(dueOn(24, 23), today)).toBeNull();
    expect(dueCountdown(dueOn(23), today)).toBeNull();
    expect(dueCountdown(null, today)).toBeNull();
    expect(dueCountdown(dueOn(29), null)).toBeNull();
  });
});

describe('StudentDashboardView', () => {
  it('shows the countdown on the next assignment and beside the status in the table', () => {
    render(
      <StudentDashboardView
        userName="Student"
        today={today}
        loading={false}
        loadError={null}
        onRetry={() => {}}
        courses={[{ id: 1, title: 'Web Services', label: 'Fall 2026', term: '', role: 'student', needsGrading: 0 }]}
        assignments={[assignment(1, dueOn(23)), assignment(2, dueOn(29))]}
        feedback={null}
      />
    );

    expect(within(screen.getByRole('region', { name: 'Up next' })).getByText('Due in 5 days')).toBeTruthy();
    const table = within(screen.getByRole('region', { name: 'Upcoming assignments' }));
    expect(table.getAllByText('Due in 5 days')).toHaveLength(1);
    expect(table.getByText('In progress')).toBeTruthy();
    expect(table.getByText('Overdue')).toBeTruthy();
  });
});
