import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DisabledReason, HoverCard, InfoTip, TipText } from '.';

describe('InfoTip', () => {
  it('opens on hover, stays open on click, and closes on Escape without closing what is behind it', async () => {
    const onEscapeOutside = vi.fn();
    document.addEventListener('keydown', onEscapeOutside);
    render(<InfoTip label="Average score">Counts everyone</InfoTip>);

    const button = screen.getByRole('button', { name: 'About Average score' });
    await userEvent.hover(button);
    expect((await screen.findByRole('tooltip')).textContent).toBe('Counts everyone');
    await userEvent.click(button);
    expect(screen.queryByRole('tooltip')).not.toBeNull();

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    expect(onEscapeOutside).not.toHaveBeenCalled();
    document.removeEventListener('keydown', onEscapeOutside);
  });
});

describe('TipText', () => {
  it('explains itself on hover and keeps its own text as its name', async () => {
    render(<TipText tip="Submitted by a TA">staff</TipText>);
    await userEvent.hover(screen.getByText('staff'));
    expect((await screen.findByRole('tooltip')).textContent).toBe('Submitted by a TA');
    expect(screen.getByText('staff').getAttribute('aria-label')).toBeNull();
  });
});

describe('DisabledReason', () => {
  it('can be focused only while there is a reason', () => {
    const { container, rerender } = render(
      <DisabledReason reason="Upload a grader first">
        <button disabled>Run</button>
      </DisabledReason>
    );
    const wrapper = container.firstElementChild;
    expect(wrapper?.getAttribute('tabindex')).toBe('0');

    rerender(
      <DisabledReason reason={null}>
        <button>Run</button>
      </DisabledReason>
    );
    expect(container.firstElementChild).toBe(wrapper);
    expect(wrapper?.getAttribute('tabindex')).toBeNull();
  });
});

describe('HoverCard', () => {
  const setup = () => {
    const onOpen = vi.fn();
    render(
      <>
        <HoverCard label="Ada Lovelace" trigger="Ada" onOpen={onOpen}>
          <a href="/first">First</a>
          <a href="/last">Last</a>
        </HoverCard>
        <p>Elsewhere</p>
      </>
    );
    return { onOpen, trigger: screen.getByRole('button', { name: 'Ada' }) };
  };
  const card = () => screen.queryByRole('dialog', { name: 'Ada Lovelace' });

  it('stays open after a click until something else is pressed', async () => {
    const { onOpen, trigger } = setup();
    await userEvent.click(trigger);
    expect(card()).not.toBeNull();
    expect(onOpen).toHaveBeenCalledTimes(1);

    await userEvent.unhover(trigger);
    expect(card()).not.toBeNull();

    fireEvent.pointerDown(screen.getByText('Elsewhere'));
    await waitFor(() => expect(card()).toBeNull());
  });

  it('opens on hover, and closes once the mouse has left', async () => {
    const { trigger } = setup();
    await userEvent.hover(trigger);
    await waitFor(() => expect(card()).not.toBeNull());
    await userEvent.unhover(trigger);
    await waitFor(() => expect(card()).toBeNull());
  });

  it('moves the keyboard into the card and back to the trigger', async () => {
    const { trigger } = setup();
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(document.activeElement).toBe(card()));

    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByText('First'));
    await userEvent.tab();
    await userEvent.tab();
    expect(document.activeElement).toBe(trigger);
    await waitFor(() => expect(card()).toBeNull());

    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(document.activeElement).toBe(card()));
    await userEvent.keyboard('{Escape}');
    expect(document.activeElement).toBe(trigger);
    await waitFor(() => expect(card()).toBeNull());
  });
});
