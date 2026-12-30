// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StudentCourseView } from './StudentCourseView';
import type { StudentAssignmentItem } from './types';

const TODAY = new Date(2026, 9, 15, 12);

function item(
  id: number,
  title: string,
  due: Date | null,
  overrides: Partial<StudentAssignmentItem> = {}
): StudentAssignmentItem {
  return {
    id,
    title,
    dueDateText: '',
    dueDate: due ? due.toISOString() : null,
    progressPercent: 0,
    isStarted: false,
    statusLabel: 'Not started',
    opensAt: null,
    isClosed: false,
    ...overrides,
  };
}

function renderView(assignments: StudentAssignmentItem[]) {
  render(
    <StudentCourseView
      mute={{ muted: false, saving: false, loadError: null, onRetry: vi.fn(), onToggle: vi.fn() }}
      courseId={1}
      course={{ title: 'Course', sequence: '', term: '' }}
      assignments={assignments}
      loadError={null}
      onRetry={vi.fn()}
      today={TODAY}
    />
  );
}

/** The text of each assignment row in a section, top to bottom. */
function rows(section: string): string[] {
  return within(screen.getByRole('region', { name: section }))
    .getAllByRole('link')
    .map((link) => link.textContent ?? '');
}

afterEach(cleanup);

describe('StudentCourseView', () => {
  it('splits past work from current work, with the most recent past work first', () => {
    renderView([
      item(1, 'Oldest', new Date(2026, 8, 1), { progressPercent: 100 }),
      item(2, 'Yesterday', new Date(2026, 9, 14, 23, 59)),
      item(3, 'Earlier today', new Date(2026, 9, 15, 8)),
      item(4, 'Next week', new Date(2026, 9, 22), { progressPercent: 100 }),
      item(5, 'Undated', null),
    ]);

    const current = rows('Current assignments');
    expect(current).toHaveLength(3);
    expect(current[0]).toContain('3Earlier today');
    expect(current[1]).toContain('4Next week');
    expect(current[2]).toContain('5Undated');

    const past = rows('Past assignments');
    expect(past).toHaveLength(2);
    expect(past[0]).toContain('2Yesterday');
    expect(past[0]).toContain('Overdue');
    expect(past[1]).toContain('1Oldest');
    expect(past[1]).toContain('Complete');
  });

  it('shows closed work as Closed, and never suggests it next', () => {
    renderView([
      item(1, 'Missed', new Date(2026, 8, 1), { isClosed: true }),
      item(2, 'Closed early', new Date(2026, 9, 22), { isClosed: true }),
    ]);
    expect(rows('Past assignments')[0]).toContain('Closed');
    expect(rows('Past assignments')[0]).not.toContain('Overdue');
    expect(rows('Current assignments')[0]).toContain('Closed');
    expect(screen.queryByRole('region', { name: 'Up next' })).toBeNull();
  });

  it('lists work that has not opened with its open date, and never suggests it next', () => {
    renderView([
      item(1, 'Later', new Date(2026, 9, 22), {
        opensAt: new Date(2026, 9, 18).toISOString(),
        statusLabel: 'Opens Oct 18',
      }),
    ]);
    expect(rows('Assignments')[0]).toContain('Opens Oct 18');
    expect(screen.queryByRole('region', { name: 'Up next' })).toBeNull();
  });

  it('keeps one list when nothing is past', () => {
    renderView([item(1, 'Next week', new Date(2026, 9, 22))]);
    expect(rows('Assignments')).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Past assignments' })).toBeNull();
  });

  it('says so when everything is past', () => {
    renderView([item(1, 'Oldest', new Date(2026, 8, 1))]);
    expect(screen.getByText('No current assignments')).toBeTruthy();
    expect(rows('Past assignments')).toHaveLength(1);
  });

  it('pages a long past list', () => {
    renderView(Array.from({ length: 30 }, (_, i) => item(i + 1, 'Lab', new Date(2026, 7, i + 1))));
    expect(rows('Past assignments')).toHaveLength(25);
    expect(screen.getByRole('navigation', { name: 'Past assignment pages' })).toBeTruthy();
  });
});
