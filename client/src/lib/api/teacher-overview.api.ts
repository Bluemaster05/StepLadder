import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';

export type TeacherDashboardDto = components['schemas']['TeacherDashboardDto'];
export type TeacherPeopleDto = components['schemas']['TeacherPeopleDto'];

/** The teacher dashboard's numbers. `today` is when the day started here, to tell what's upcoming. */
export async function getTeacherDashboard(today: Date): Promise<ApiResponse<TeacherDashboardDto>> {
  const { data, error } = await client.GET('/api/teacher-overview/dashboard', {
    params: { query: { today: today.toISOString() } },
  });
  if (error || !data) return apiFailure(error, 'Failed to load the dashboard');
  return { success: true, data, error: null };
}

/** Everyone in the teacher's current courses, and how many invites each course has. */
export async function getTeacherPeople(): Promise<ApiResponse<TeacherPeopleDto>> {
  const { data, error } = await client.GET('/api/teacher-overview/people');
  if (error || !data) return apiFailure(error, 'Failed to load your students');
  return { success: true, data, error: null };
}
