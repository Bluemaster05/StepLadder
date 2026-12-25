// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CreateAssignmentModal } from './CreateAssignmentModal';
import { parseCourseForm } from './types';
import { useAssignmentForm } from '@/lib/hooks/useAssignmentForm';
import { createAssignment, getAssignmentById, type AssignmentResponseDto } from '@/lib/api/assignments.api';
import { ok } from '@/test/api';

vi.mock('@/lib/api/assignments.api', () => ({
  createAssignment: vi.fn(),
  updateAssignment: vi.fn(),
  getAssignmentById: vi.fn(),
}));

function TestHarness({ assignmentId = null }: { assignmentId?: number | null }) {
  const form = useAssignmentForm({
    onClose: vi.fn(),
    courseId: 1,
    assignmentId,
  });
  return <CreateAssignmentModal isOpen onClose={vi.fn()} form={form} />;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('CreateAssignmentModal and useAssignmentForm', () => {
  it('shows the 50-character count live as you type and flags titles over 50 characters', async () => {
    const user = userEvent.setup();
    render(<TestHarness />);

    const input = screen.getByPlaceholderText('Assignment Name');
    expect(screen.getByText('0 / 50 characters')).toBeTruthy();

    await user.type(input, 'Lab 1');
    expect(screen.getByText('5 / 50 characters')).toBeTruthy();

    const longTitle = 'A'.repeat(55);
    await user.clear(input);
    await user.type(input, longTitle);

    expect(screen.getByText('55 / 50 characters — must be 50 or fewer')).toBeTruthy();
    expect(input.getAttribute('aria-invalid')).toBe('true');

    await user.click(screen.getByRole('button', { name: 'Create Assignment' }));
    expect(createAssignment).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe(
      'Assignment title must be 50 characters or fewer.'
    );
  });

  it('says when the due date closed the assignment, until late work is allowed or it moves', async () => {
    const user = userEvent.setup();
    const note = 'Closed because the due date has passed';
    vi.mocked(getAssignmentById).mockResolvedValue(
      ok<AssignmentResponseDto>({ id: 42, title: 'Lab', due_date: '2020-01-01T12:00:00.000Z' })
    );

    render(<TestHarness assignmentId={42} />);

    expect(await screen.findByText(note)).toBeTruthy();
    await user.click(screen.getByRole('checkbox', { name: /Allow late submissions/ }));
    expect(screen.queryByText(note)).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: /Allow late submissions/ }));
    await user.click(screen.getByRole('button', { name: 'Clear due date' }));
    expect(screen.queryByText(note)).toBeNull();
  });

  it('displays formatted server errors in an alert when loading an assignment to edit fails', async () => {
    vi.mocked(getAssignmentById).mockResolvedValue({
      success: false,
      data: null,
      error: { message: 'Could not reach the server. Try again in a moment.', code: '0' },
    });

    render(<TestHarness assignmentId={42} />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Could not reach the server. Try again in a moment.');
    // No blank form to save over the assignment
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('parseCourseForm', () => {
  it('validates title length, sequence number cap, and year cap', () => {
    expect(
      parseCourseForm({ title: 'A'.repeat(51), sequenceNumber: '', semester: '', year: '' })
    ).toEqual({
      details: null,
      error: 'Course title must be 50 characters or fewer.',
    });

    expect(
      parseCourseForm({ title: 'CS', sequenceNumber: '1000000', semester: '', year: '' })
    ).toEqual({
      details: null,
      error: 'Sequence number must be at most 999,999.',
    });

    expect(
      parseCourseForm({ title: 'CS', sequenceNumber: '12.5', semester: '', year: '' })
    ).toEqual({
      details: null,
      error: 'Sequence number must be a non-negative whole number.',
    });

    expect(
      parseCourseForm({ title: 'CS', sequenceNumber: '', semester: '', year: '10000' })
    ).toEqual({
      details: null,
      error: 'Year must be at most 9999.',
    });
  });
});
