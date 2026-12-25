import { act, renderHook, screen } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reportSessionActive, reportSessionExpired } from '@/lib/api/session';
import { useErrorSnackbar } from '@/lib/hooks/useErrorSnackbar';
import { dismissNotification, notifyError, notifySuccess } from '@/lib/notifications';
import { renderWithSnackbars } from '@/test/snackbars';

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe('SnackbarHost', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    window.history.pushState({}, '', '/');
  });

  it('keeps an error until it is dismissed', () => {
    renderWithSnackbars(null);
    act(() => notifyError("The config wasn't saved.", { details: ['Name is taken', 'Memory is too high'] }));
    wait(60 * 60 * 1000);
    expect(screen.getByRole('alert').textContent).toContain("The config wasn't saved.");
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('takes a success away by itself, but not while it is being read', () => {
    renderWithSnackbars(null);
    act(() => notifySuccess('Limits saved.'));
    fireEvent.mouseEnter(screen.getByRole('status'));
    wait(20_000);
    expect(screen.getByRole('status')).toBeTruthy();
    fireEvent.mouseLeave(screen.getByRole('status'));
    wait(10_000);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows the same failure once, however often it happens', () => {
    renderWithSnackbars(null);
    act(() => {
      notifyError('Could not start the job');
      notifyError('Could not start the job');
      notifyError('Something else');
    });
    expect(screen.getAllByRole('alert')).toHaveLength(2);
  });

  it('folds older errors away once there are more than three', () => {
    renderWithSnackbars(null);
    act(() => {
      notifyError('Session over', { action: { label: 'Sign in', href: '/login' } });
      ['One', 'Two', 'Three', 'Four'].forEach((message) => notifyError(message));
    });
    const shown = () => screen.getAllByRole('alert').map((alert) => alert.querySelector('p')?.textContent);
    // The newest ones, and the one that offers a way out
    expect(shown()).toEqual(['Session over', 'Three', 'Four']);

    fireEvent.click(screen.getByRole('button', { name: 'Show 2 more' }));
    expect(shown()).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[2]);
    expect(shown()).toEqual(['Session over', 'Two', 'Three']);

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss all' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('offers to sign in when the session has ended, on signed-in pages only', () => {
    renderWithSnackbars(null);
    act(() => reportSessionExpired());
    expect(screen.queryByRole('alert')).toBeNull();
    reportSessionActive();
    window.history.pushState({}, '', '/teacher/dashboard');
    act(() => reportSessionExpired());
    expect(screen.getByRole('link').getAttribute('href')).toBe('/login');
    reportSessionActive();
  });
});

describe('useErrorSnackbar', () => {
  const props: { message: string | null } = { message: null };

  it('follows a refresh that fails and then works again, and stays dismissed', () => {
    renderWithSnackbars(null);
    const { rerender, unmount } = renderHook(({ message }) => useErrorSnackbar('jobs', message), {
      initialProps: props,
    });
    expect(screen.queryByRole('alert')).toBeNull();
    rerender({ message: 'Failed to load jobs' });
    expect(screen.getByRole('alert')).toBeTruthy();
    act(() => dismissNotification('jobs'));
    rerender({ message: 'Failed to load jobs' });
    expect(screen.queryByRole('alert')).toBeNull();
    rerender({ message: null });
    rerender({ message: 'Failed to load jobs' });
    expect(screen.getByRole('alert')).toBeTruthy();
    act(() => unmount());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
