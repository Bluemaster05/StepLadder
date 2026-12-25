import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred, failed, ok } from '@/test/api';
import type { ApiResponse } from './types/ApiResponse.type';
import { clearSharedRequests, sharedRequest } from './sharedRequest';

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
