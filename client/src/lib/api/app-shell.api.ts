import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';
import { sharedRequest } from './sharedRequest';

type AppShellDto = components['schemas']['AppShellDto'];

/**
 * The signed-in user's profile, courses and what the sidebar links to. Use the functions that
 * read one part of it (getProfile, getCourses, ...): they all share this one request.
 */
export const getAppShell = sharedRequest(async (): Promise<ApiResponse<AppShellDto>> => {
  const { data, error } = await client.GET('/api/app-shell');
  if (error || !data) return apiFailure(error, 'Failed to load your account');
  return { success: true, data, error: null };
});

/** One part of the app shell's data, as a reply of its own. */
export async function appShellPart<T>(pick: (shell: AppShellDto) => T): Promise<ApiResponse<T>> {
  const res = await getAppShell();
  return res.success ? { success: true, data: pick(res.data), error: null } : res;
}
