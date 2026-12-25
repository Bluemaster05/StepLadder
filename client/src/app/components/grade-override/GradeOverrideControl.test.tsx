import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GradeOverrideControl, type GradeOverrideControlProps } from './GradeOverrideControl';

function setup(props: Partial<GradeOverrideControlProps> = {}) {
  return render(
    <GradeOverrideControl
      label="Step grade"
      points={10}
      grade={6}
      isOverridden={false}
      originalGrade={null}
      {...props}
    />
  );
}

/** The buttons are found by place, not wording, so a copy change doesn't break these. */
const open = () => fireEvent.click(screen.getAllByRole('button')[0]);
const type = (value: string) => fireEvent.change(screen.getByRole('spinbutton'), { target: { value } });
const submit = () => fireEvent.submit(screen.getByRole('spinbutton'));

describe('GradeOverrideControl', () => {
  it('shows people who cannot override only an existing override', () => {
    const { container, rerender } = setup();
    expect(container.innerHTML).toBe('');
    rerender(<GradeOverrideControl label="Step grade" points={10} grade={9} isOverridden originalGrade={6} />);
    expect(container.textContent).toContain('9/10');
    expect(container.textContent).toContain('6/10');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('saves a new grade and closes', async () => {
    const onSave = vi.fn(async () => null);
    setup({ onSave });
    open();
    type('9');
    submit();
    expect(onSave).toHaveBeenCalledWith(9);
    await waitFor(() => expect(screen.queryByRole('spinbutton')).toBeNull());
  });

  it.each(['', '-1', '11', '2.5'])('does not save "%s"', (value) => {
    const onSave = vi.fn(async () => null);
    setup({ onSave });
    open();
    type(value);
    submit();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('keeps what was typed when saving fails', async () => {
    setup({ onSave: async () => 'Down' });
    open();
    type('9');
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe('Down');
    expect(screen.getByRole('spinbutton')).toHaveProperty('value', '9');
  });

  it('removes an override', async () => {
    const onSave = vi.fn(async () => null);
    setup({ onSave, isOverridden: true, originalGrade: 4 });
    fireEvent.click(screen.getAllByRole('button')[1]);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null));
  });
});
