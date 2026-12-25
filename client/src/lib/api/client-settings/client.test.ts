import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listJobs } from '../admin-jobs.api';
import { getAssignments } from '../assignments.api';
import { deleteCourse, getCourses } from '../courses.api';
import { SERVER_UNREACHABLE_MESSAGE } from '../errorMessage';
import { reportSessionActive, subscribeSessionExpired } from '../session';

vi.mock('../connectivity', () => ({ reportApiReachable: vi.fn(), reportPossibleOutage: vi.fn() }));

const json = (status: number, message: unknown) =>
  new Response(JSON.stringify({ statusCode: status, message }), { status });

/** Stubs fetch: `api` answers the call under test, `refresh` the token refresh. */
function stubFetch(api: () => Response, refresh: () => Response = () => json(401, 'Unauthorized')) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request | string) => {
      const url = typeof input === 'string' ? input : input.url;
      calls.push(new URL(url, 'http://localhost').pathname);
      if (url.includes('/csrf-token')) return new Response('{"token":"t"}');
      if (url.includes('/auth/refresh')) return refresh();
      return api();
    })
  );
  return calls;
}

describe('failed API responses', () => {
  beforeEach(() => reportSessionActive());
  afterEach(() => vi.unstubAllGlobals());

  it('reports an unreachable API instead of throwing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    for (const call of [getCourses, listJobs, () => deleteCourse(1)]) {
      const res = await call();
      expect(res.error).toEqual({ message: SERVER_UNREACHABLE_MESSAGE, code: '0' });
    }
  });

  it('treats an empty error body as a failure, not a success', async () => {
    stubFetch(() => new Response('', { status: 502, headers: { 'Content-Length': '0' } }));
    const res = await deleteCourse(1);
    expect(res.success).toBe(false);
    expect(res.error?.code).toBe('502');
  });

  it("never shows a proxy's HTML error page", async () => {
    stubFetch(() => new Response('<html><h1>413</h1></html>', { status: 413 }));
    const res = await getCourses();
    expect(res.error?.code).toBe('413');
    expect(res.error?.message).not.toContain('<');
  });

  it('says what failed on a 500 instead of "Internal server error"', async () => {
    stubFetch(() => json(500, 'Internal server error'));
    const res = await getAssignments();
    expect(res.error?.code).toBe('500');
    expect(res.error?.message).toMatch(/^Could not load assignments\. /);
    expect(res.error?.message).not.toMatch(/internal server error/i);
  });

  it("keeps the server's own reason when there is one", async () => {
    stubFetch(() => json(409, 'This course has submissions'));
    expect((await deleteCourse(1)).error?.message).toBe('This course has submissions');
  });

  it('reports an ended session once, however many requests fail', async () => {
    const onExpired = vi.fn();
    const unsubscribe = subscribeSessionExpired(onExpired);
    stubFetch(() => json(401, 'Unauthorized'));
    const res = await getCourses();
    await getCourses();
    unsubscribe();
    expect(res.error?.code).toBe('401');
    expect(res.error?.message).toMatch(/session has expired/);
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it("doesn't ask the user to sign in again when only the refresh failed", async () => {
    const onExpired = vi.fn();
    const unsubscribe = subscribeSessionExpired(onExpired);
    stubFetch(
      () => json(401, 'Unauthorized'),
      () => new Response('', { status: 502 })
    );
    const res = await getCourses();
    unsubscribe();
    expect(res.error?.code).toBe('503');
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('sends a request again with a new token when the CSRF token went stale', async () => {
    const replies = [json(403, 'invalid csrf token'), new Response(null, { status: 204 })];
    const calls = stubFetch(() => replies.shift() ?? json(500, 'too many calls'));
    expect((await deleteCourse(1)).success).toBe(true);
    expect(calls.filter((path) => path === '/api/courses/1')).toHaveLength(2);
    expect(calls.filter((path) => path.endsWith('/csrf-token'))).toHaveLength(2);
  });
});
