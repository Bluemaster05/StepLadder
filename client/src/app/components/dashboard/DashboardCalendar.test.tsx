import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { DashboardCalendar } from './DashboardCalendar';

const deadline = (id: number, title: string, day: number, hour: number) => ({
  id,
  title,
  courseTitle: 'Web Services',
  dueDate: new Date(2026, 11, day, hour).toISOString(),
  href: `/teacher/courses/1/assignments/${id}`,
});

describe('DashboardCalendar', () => {
  it("lists a day's assignments, earliest first, with links to them", async () => {
    render(
      <DashboardCalendar
        today={new Date(2026, 11, 24)}
        deadlines={[deadline(2, 'Checkoff Lab', 29, 17), deadline(1, 'REST API Basics', 29, 9), deadline(3, 'Drills', 30, 9)]}
        legend="Assignment due"
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'Tuesday, December 29, 2 due' }));

    const links = within(screen.getByRole('dialog')).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['REST API Basics', '/teacher/courses/1/assignments/1'],
      ['Checkoff Lab', '/teacher/courses/1/assignments/2'],
    ]);
  });

  it('leaves days with nothing due as plain text', () => {
    render(<DashboardCalendar today={new Date(2026, 11, 24)} deadlines={[]} legend="Assignment due" />);
    expect(screen.queryByRole('button', { name: /due$/ })).toBeNull();
    expect(screen.getByText('24').tagName).toBe('SPAN');
  });
});
