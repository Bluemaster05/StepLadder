import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import HeaderMenu from './HeaderMenu';

function setup() {
  render(
    <>
      <HeaderMenu>
        <button type="button">Inside</button>
      </HeaderMenu>
      <button type="button">Outside</button>
    </>
  );
  return screen.getByRole('button', { name: 'Toggle navigation menu' });
}

describe('HeaderMenu', () => {
  it('opens and closes from the button', async () => {
    const button = setup();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    await userEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes on Escape and returns focus to the button', async () => {
    const button = setup();
    await userEvent.click(button);
    await userEvent.tab();
    await userEvent.keyboard('{Escape}');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);
  });

  it('stays open for clicks inside and closes for clicks outside', async () => {
    const button = setup();
    await userEvent.click(button);
    await userEvent.click(screen.getByRole('button', { name: 'Inside' }));
    expect(button.getAttribute('aria-expanded')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: 'Outside' }));
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });
});
