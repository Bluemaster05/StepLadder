import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DueDateOverrideControl, type DueDateOverrideControlProps } from './DueDateOverrideControl';

const baseDueDate = '2026-12-28T23:59:00.000Z';
const override = {
  dueDate: '2027-01-03T23:59:00.000Z',
  originalDueDate: baseDueDate,
  overriddenBy: null,
  overriddenAt: '2026-12-25T12:00:00.000Z',
};

function setup(props: Partial<DueDateOverrideControlProps> = {}) {
  return render(
    <DueDateOverrideControl
      baseDueDate={baseDueDate}
      dueDateOverride={null}
      {...props}
    />
  );
}

describe('DueDateOverrideControl', () => {
  it('shows read-only users only an existing extension', () => {
    const { container, rerender } = setup();
    expect(container.innerHTML).toBe('');
    rerender(<DueDateOverrideControl baseDueDate={baseDueDate} dueDateOverride={override} />);
    expect(container.textContent).toContain('Due date');
    expect(container.textContent).toContain('Class due');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('saves an extended due date as an ISO timestamp and closes', async () => {
    const onSave = vi.fn(async () => null);
    setup({ onSave });
    fireEvent.click(screen.getAllByRole('button')[0]);
    const input = screen.getByLabelText('Student due date');
    fireEvent.change(input, { target: { value: '2027-01-04T23:59' } });
    fireEvent.submit(input);
    expect(onSave).toHaveBeenCalledWith(new Date('2027-01-04T23:59').toISOString());
    await waitFor(() => expect(screen.queryByLabelText('Student due date')).toBeNull());
  });

  it('keeps the input open when saving fails', async () => {
    setup({ onSave: async () => 'Server error' });
    fireEvent.click(screen.getAllByRole('button')[0]);
    const input = screen.getByLabelText('Student due date');
    fireEvent.change(input, { target: { value: '2027-01-04T23:59' } });
    fireEvent.submit(input);
    expect((await screen.findByRole('alert')).textContent).toBe('Server error');
    expect(screen.getByLabelText('Student due date')).toHaveProperty('value', '2027-01-04T23:59');
  });

  it('removes an extension', async () => {
    const onSave = vi.fn(async () => null);
    setup({ onSave, dueDateOverride: override });
    fireEvent.click(screen.getAllByRole('button')[1]);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null));
  });
});
