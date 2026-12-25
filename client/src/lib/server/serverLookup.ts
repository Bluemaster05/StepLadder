import { cookies, headers } from 'next/headers';
import { baseUrl } from '@/lib/api/client-settings/baseUrl';
import type { components } from '@/lib/api/client-settings/schema';
import type { RedirectLookup } from '@/lib/redirectPaths';
import { rolesFromAccessToken, type AccountRole } from '@/lib/routeAccess';

type Schemas = components['schemas'];

/** The browser can do the same lookup, so don't hold a page up for long. */
const TIMEOUT_MS = 2000;

/** Where this server reaches the API; empty when the API is only known by the site's own address. */
const apiOrigin = () => process.env.API_INTERNAL_URL || baseUrl;

/** Reads from the API as the signed-in user. Null if it can't, e.g. when their token has expired. */
async function read<T>(path: string): Promise<T | null> {
  const origin = apiOrigin();
  const token = (await cookies()).get('access_token')?.value;
  if (!origin || !token) return null;
  const forwardedFor = (await headers()).get('x-forwarded-for');
  try {
    const res = await fetch(`${origin}${path}`, {
      headers: {
        cookie: `access_token=${token}`,
        // So the API's request log shows the visitor, not this server
        ...(forwardedFor && { 'x-forwarded-for': forwardedFor }),
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** For pages that only redirect: finds where to before anything is sent to the browser. */
export const serverLookup: RedirectLookup = {
  courses: () => read<Schemas['CourseResponseDto'][]>('/api/courses'),
  course: (id) => read<Schemas['CourseResponseDto']>(`/api/courses/${id}`),
  assignment: (id) => read<Schemas['AssignmentResponseDto']>(`/api/assignments/${id}`),
};

/** The signed-in user's account roles, or null when their access token has expired. */
export async function serverRoles(): Promise<AccountRole[] | null> {
  return rolesFromAccessToken((await cookies()).get('access_token')?.value);
}
