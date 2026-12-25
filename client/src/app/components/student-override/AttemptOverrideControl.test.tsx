import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AttemptOverrideControl, type AttemptOverrideControlProps } from './AttemptOverrideControl';

function setup(props: Partial<AttemptOverrideControlProps> = {}) {
  return render(
    <AttemptOverrideControl
      attemptsUsed={2}
      baseMaxAttempts={2}
      extraAttempts={null}
      {...props}
    />
  );
}

const open = () => fireEvent.click(screen.getAllByRole('button')[0]);
const type = (value: string) => fireEvent.change(screen.getByRole('spinbutton'), { target: { value } });
const submit = () => fireEvent.submit(screen.getByRole('spinbutton'));

describe('AttemptOverrideControl', () => {
  it('renders nothing for unlimited steps', () => {
    const { container } = setup({ baseMaxAttempts: null, onSave: vi.fn(async () => null) });
    expect(container.innerHTML).toBe('');
  });

  it('shows read-only users only an existing override', () => {
    const { container, rerender } = setup();
    expect(container.innerHTML).toBe('');
    rerender(<AttemptOverrideControl attemptsUsed={2} baseMaxAttempts={2} extraAttempts={3} />);
    expect(container.textContent).toContain('2 of 5');
    expect(container.textContent).toContain('+3 extra');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('saves extra attempts and closes the form', async () => {
    const onSave = vi.fn(async () => null);
    setup({ onSave });
    open();
    type('2');
    submit();
    expect(onSave).toHaveBeenCalledWith(2);
    await waitFor(() => expect(screen.queryByRole('spinbutton')).toBeNull());
  });

  it.each(['', '0', '-2', '1.5'])('does not save "%s"', (value) => {
    const onSave = vi.fn(async () => null);
    setup({ onSave });
    open();
    type(value);
    submit();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('keeps the input open when saving fails', async () => {
    setup({ onSave: async () => 'Could not save' });
    open();
    type('3');
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe('Could not save');
    expect(screen.getByRole('spinbutton')).toHaveProperty('value', '3');
  });

  it('removes an override', async () => {
    const onSave = vi.fn(async () => null);
    setup({ onSave, extraAttempts: 2 });
    fireEvent.click(screen.getAllByRole('button')[1]);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null));
  });
});
