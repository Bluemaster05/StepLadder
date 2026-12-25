import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';
import { prefetchable } from './sharedRequest';

export type TeacherDashboardDto = components['schemas']['TeacherDashboardDto'];
export type TeacherPeopleDto = components['schemas']['TeacherPeopleDto'];

/** The teacher dashboard's numbers. `today` is when the day started here, to tell what's upcoming. */
export const getTeacherDashboard = prefetchable(async (today: Date): Promise<ApiResponse<TeacherDashboardDto>> => {
  const { data, error } = await client.GET('/api/teacher-overview/dashboard', {
    params: { query: { today: today.toISOString() } },
  });
  if (error || !data) return apiFailure(error, 'Could not load the dashboard');
  return { success: true, data, error: null };
});

/** Everyone in the teacher's current courses, and how many invites each course has. */
export const getTeacherPeople = prefetchable(async (): Promise<ApiResponse<TeacherPeopleDto>> => {
  const { data, error } = await client.GET('/api/teacher-overview/people');
  if (error || !data) return apiFailure(error, 'Could not load your students');
  return { success: true, data, error: null };
});
