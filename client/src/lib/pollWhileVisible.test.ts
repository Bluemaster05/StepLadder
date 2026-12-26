import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pollWhileVisible } from './pollWhileVisible';

describe('pollWhileVisible', () => {
  let hidden = false;
  const show = (isShown: boolean) => {
    hidden = !isShown;
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const load = vi.fn(() => Promise.resolve(false));

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    hidden = false;
    load.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('loads now, then at every interval until it is stopped', async () => {
    const stop = pollWhileVisible(load, 1000);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(load).toHaveBeenCalledTimes(3);
    stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('asks again right away after an answer that was fetched ahead', async () => {
    load.mockResolvedValueOnce(true);
    const stop = pollWhileVisible(load, 1000);
    await vi.advanceTimersByTimeAsync(10);
    expect(load).toHaveBeenCalledTimes(2);
    stop();
  });

  it('waits while the tab is hidden, and loads when it is shown again', async () => {
    const stop = pollWhileVisible(load, 1000);
    await vi.advanceTimersByTimeAsync(0);
    show(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(load).toHaveBeenCalledTimes(1);
    show(true);
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(load).toHaveBeenCalledTimes(3);
    stop();
  });
});
