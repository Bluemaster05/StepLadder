import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NumberSpinner, type NumberSpinnerProps } from './NumberSpinner';

type FieldProps = Partial<NumberSpinnerProps> & {
  start: number | null;
  onValue?: (value: number | null) => void;
};

/** Keeps the value the way a form does, with a new onChange on every render. */
function Field({ start, onValue, ...props }: FieldProps) {
  const [value, setValue] = useState(start);
  return (
    <>
      <NumberSpinner
        {...props}
        value={value}
        onChange={(next) => {
          setValue(next);
          onValue?.(next);
        }}
      />
      <button onClick={() => setValue(42)}>set 42</button>
      <button onClick={() => setValue(null)}>clear</button>
    </>
  );
}

const input = () => screen.getByRole<HTMLInputElement>('spinbutton');

describe('NumberSpinner', () => {
  it('shows the value, and follows it when the form changes it', async () => {
    render(<Field start={5} allowNull />);
    expect(input().value).toBe('5');
    await userEvent.click(screen.getByText('set 42'));
    expect(input().value).toBe('42');
    await userEvent.click(screen.getByText('clear'));
    expect(input().value).toBe('');
  });

  it('lets the field be emptied while typing a new number', async () => {
    const onValue = vi.fn();
    render(<Field start={5} onValue={onValue} />);
    await userEvent.clear(input());
    expect(input().value).toBe('');
    await userEvent.type(input(), '12');
    expect(input().value).toBe('12');
    expect(onValue).toHaveBeenLastCalledWith(12);
  });

  it('falls back to the minimum when left empty', async () => {
    const onValue = vi.fn();
    render(<Field start={5} min={1} onValue={onValue} />);
    await userEvent.clear(input());
    fireEvent.blur(input());
    expect(input().value).toBe('1');
    expect(onValue).toHaveBeenLastCalledWith(1);
  });

  it('brings a typed number back inside the limits', async () => {
    const onValue = vi.fn();
    render(<Field start={5} max={10} onValue={onValue} />);
    await userEvent.type(input(), '0');
    expect(input().value).toBe('10');
    await userEvent.type(input(), '5');
    expect(input().value).toBe('10');
    expect(onValue).toHaveBeenLastCalledWith(10);
  });

  it('lowers the value when the limit drops below it', () => {
    const onValue = vi.fn();
    const { rerender } = render(<Field start={8} max={10} onValue={onValue} />);
    expect(onValue).not.toHaveBeenCalled();
    rerender(<Field start={8} max={6} onValue={onValue} />);
    expect(onValue).toHaveBeenCalledWith(6);
    expect(input().value).toBe('6');
  });

  it('steps with the arrow keys and stops at the limits', async () => {
    render(<Field start={8} max={10} />);
    await userEvent.type(input(), '{ArrowUp}{ArrowUp}{ArrowUp}');
    expect(input().value).toBe('10');
    await userEvent.type(input(), '{ArrowDown}');
    expect(input().value).toBe('9');
  });

  it('does not loop on a value that is not a number', () => {
    render(<NumberSpinner value={NaN} onChange={vi.fn()} />);
    expect(input().value).toBe('NaN');
  });
});
