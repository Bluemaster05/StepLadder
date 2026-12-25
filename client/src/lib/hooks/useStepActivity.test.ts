import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordStepActivity } from '@/lib/api/analytics.api';
import { useStepActivity } from './useStepActivity';

vi.mock('@/lib/api/analytics.api');

const MINUTE = 60_000;
const sent = () => vi.mocked(recordStepActivity).mock.calls;

/** Time passing with the mouse moving now and then. */
function work(ms: number) {
  for (let passed = 0; passed < ms; passed += 30_000) {
    window.dispatchEvent(new Event('pointermove'));
    act(() => void vi.advanceTimersByTime(30_000));
  }
}

function setVisibility(state: DocumentVisibilityState) {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('useStepActivity', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(recordStepActivity).mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('says a step was opened, then sends a minute at a time', () => {
    renderHook(() => useStepActivity(new Set([7]), true));
    expect(sent()).toEqual([[7, 0]]);
    work(2 * MINUTE);
    expect(sent()).toEqual([
      [7, 0],
      [7, 60],
      [7, 60],
    ]);
  });

  it('stops counting when nobody is there', () => {
    renderHook(() => useStepActivity(new Set([7]), true));
    act(() => void vi.advanceTimersByTime(30 * MINUTE));
    const total = sent().reduce((sum, [, seconds]) => sum + seconds, 0);
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(180);
  });

  it('sends what is left when the page is hidden, and nothing after', () => {
    renderHook(() => useStepActivity(new Set([7]), true));
    work(30_000);
    setVisibility('hidden');
    expect(sent().at(-1)).toEqual([7, 30]);
    const count = sent().length;
    work(5 * MINUTE);
    expect(sent()).toHaveLength(count);
  });

  it('follows the step the student clicks in', () => {
    document.body.innerHTML = '<div data-step-id="8"><button>Submit</button></div>';
    const open = new Set([7, 8]);
    renderHook(() => useStepActivity(open, true));
    work(30_000);
    act(() => {
      document.querySelector('button')?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(sent()).toEqual([
      [7, 0],
      [7, 30],
      [8, 0],
    ]);
  });

  it('does nothing while off or with every step closed', () => {
    renderHook(() => useStepActivity(new Set([7]), false));
    renderHook(() => useStepActivity(new Set(), true));
    work(2 * MINUTE);
    expect(sent()).toEqual([]);
  });
});
