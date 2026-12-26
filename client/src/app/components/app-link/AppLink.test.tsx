import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppLink, LinkIntentProvider } from '.';

describe('AppLink', () => {
  const onIntent = vi.fn();
  const link = () => {
    render(
      <LinkIntentProvider value={onIntent}>
        <AppLink href="/teacher/students">Students</AppLink>
      </LinkIntentProvider>
    );
    return screen.getByRole('link', { name: 'Students' });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    onIntent.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts resting on the link, not passing over it', () => {
    const el = link();
    fireEvent.pointerEnter(el);
    vi.advanceTimersByTime(50);
    fireEvent.pointerLeave(el);
    vi.advanceTimersByTime(500);
    expect(onIntent).not.toHaveBeenCalled();

    fireEvent.pointerEnter(el);
    vi.advanceTimersByTime(100);
    expect(onIntent.mock.calls).toEqual([['/teacher/students']]);
  });

  it('counts keyboard focus', () => {
    fireEvent.focus(link());
    vi.advanceTimersByTime(100);
    expect(onIntent).toHaveBeenCalledTimes(1);
  });

  it('starts at once on a mouse press, but not on a touch, which may be a scroll', () => {
    const el = link();
    fireEvent.pointerDown(el, { pointerType: 'touch', button: 0 });
    expect(onIntent).not.toHaveBeenCalled();
    fireEvent.pointerDown(el, { pointerType: 'mouse', button: 0 });
    expect(onIntent).toHaveBeenCalledTimes(1);
  });

  it('does not start again after a click has opened the page', () => {
    const el = link();
    fireEvent.pointerDown(el, { pointerType: 'mouse', button: 0 });
    fireEvent.focus(el);
    // Stops jsdom from trying to navigate
    el.addEventListener('click', (e) => e.preventDefault());
    fireEvent.click(el);
    vi.advanceTimersByTime(500);
    expect(onIntent).toHaveBeenCalledTimes(1);
  });
});
