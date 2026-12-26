import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred, failed, ok } from '@/test/api';
import type { ApiResponse } from './types/ApiResponse.type';
import { clearSharedRequests, isFetchedAhead, prefetchable, sharedRequest } from './sharedRequest';

describe('sharedRequest', () => {
  const load = vi.fn<(id: number) => Promise<ApiResponse<string>>>();
  const get = sharedRequest(load);

  beforeEach(() => {
    vi.useFakeTimers();
    load.mockReset();
    load.mockImplementation((id) => Promise.resolve(ok(`answer ${id}`)));
    clearSharedRequests();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('makes one request for calls made together, and one per set of arguments', async () => {
    const [a, b, other] = await Promise.all([get(1), get(1), get(2)]);
    expect(a).toBe(b);
    expect(other.data).toBe('answer 2');
    expect(load.mock.calls).toEqual([[1], [2]]);
  });

  it('reuses an answer for a while, then asks again', async () => {
    await get(1);
    vi.advanceTimersByTime(29_000);
    await get(1);
    expect(load).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2_000);
    await get(1);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('asks again after a failure', async () => {
    load.mockResolvedValueOnce(failed('Down'));
    expect((await get(1)).success).toBe(false);
    expect((await get(1)).success).toBe(true);
    load.mockRejectedValueOnce(new Error('Aborted'));
    get.clear();
    await expect(get(1)).rejects.toThrow('Aborted');
    expect((await get(1)).success).toBe(true);
  });

  it("doesn't reuse a read that was under way when something changed", async () => {
    const old = deferred<ApiResponse<string>>();
    load.mockReturnValueOnce(old.promise);
    const before = get(1);
    clearSharedRequests();
    old.resolve(ok('old'));
    expect((await before).data).toBe('old');
    expect((await get(1)).data).toBe('answer 1');
  });
});

describe('prefetchable', () => {
  const load = vi.fn<(id: number) => Promise<ApiResponse<string>>>();
  const get = prefetchable(load);

  beforeEach(() => {
    vi.useFakeTimers();
    load.mockReset();
    load.mockImplementation((id) => Promise.resolve(ok(`answer ${id}`)));
    clearSharedRequests();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('answers the next call from a request started earlier, once', async () => {
    get.prefetch(1);
    get.prefetch(1);
    expect(load).toHaveBeenCalledTimes(1);
    expect((await get(1)).data).toBe('answer 1');
    expect(load).toHaveBeenCalledTimes(1);
    // A reload has to see what changed
    await get(1);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("doesn't use an answer that is old, failed, or from before a change", async () => {
    get.prefetch(1);
    await vi.advanceTimersByTimeAsync(11_000);
    await get(1);
    expect(load).toHaveBeenCalledTimes(2);

    load.mockResolvedValueOnce(failed('Down'));
    get.prefetch(1);
    await vi.advanceTimersByTimeAsync(0);
    expect((await get(1)).success).toBe(true);

    load.mockResolvedValueOnce(ok('old'));
    get.prefetch(1);
    clearSharedRequests();
    expect((await get(1)).data).toBe('answer 1');
  });

  it('leaves a request that throws to the page', async () => {
    load.mockRejectedValueOnce(new Error('Aborted'));
    get.prefetch(1);
    await vi.advanceTimersByTimeAsync(0);
    expect((await get(1)).success).toBe(true);
  });

  it('says when an answer was already waiting, which may be old', async () => {
    load.mockImplementation(() => Promise.resolve(ok('answer')));
    get.prefetch(7);
    expect(isFetchedAhead(await get(7))).toBe(false);

    load.mockImplementation(() => Promise.resolve(ok('answer')));
    get.prefetch(7);
    await vi.advanceTimersByTimeAsync(100);
    expect(isFetchedAhead(await get(7))).toBe(true);
    expect(isFetchedAhead(await get(7))).toBe(false);
  });

  it('matches a time range that counts back from now, and not another range', async () => {
    const find = vi.fn((_query: { from: string; to?: string; limit?: number }) => Promise.resolve(ok('answer')));
    const list = prefetchable(find);
    const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

    list.prefetch({ from: hoursAgo(24), to: hoursAgo(0), limit: 5 });
    await vi.advanceTimersByTimeAsync(3_000);
    await list({ from: hoursAgo(1), to: hoursAgo(0), limit: 5 });
    expect(find).toHaveBeenCalledTimes(2);
    await list({ limit: 5, to: hoursAgo(0), from: hoursAgo(24) });
    expect(find).toHaveBeenCalledTimes(2);
  });
});
