import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import type { GradesFile } from './courses.api';
import { apiFailure } from './apiFailure';
import { prefetchable } from './sharedRequest';

export type AssignmentAnalyticsDto = components['schemas']['AssignmentAnalyticsDto'];
export type AssignmentStudentDto = components['schemas']['AssignmentStudentDto'];
export type CourseAnalyticsDto = components['schemas']['CourseAnalyticsDto'];
export type CourseStudentDto = components['schemas']['CourseStudentDto'];
export type StepAnalyticsDto = components['schemas']['StepAnalyticsDto'];
export type StepStudentDto = components['schemas']['StepStudentDto'];
export type StepStatsDto = components['schemas']['StepStatsDto'];
export type NumberSummaryDto = components['schemas']['NumberSummaryDto'];
export type DistributionDto = components['schemas']['DistributionDto'];
export type CorrelationDto = components['schemas']['CorrelationDto'];
export type ActivityDto = components['schemas']['ActivityDto'];
export type InsightDto = components['schemas']['InsightDto'];
export type TimelineDto = components['schemas']['TimelineDto'];
export type StepState = components['schemas']['StepStateEnum'];
export type StudentFlag = components['schemas']['StudentFlagEnum'];
export type StudentProgress = components['schemas']['StudentProgressEnum'];

/** Days and hours in the numbers are the reader's own. */
const localZone = () => ({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });

export const getAssignmentAnalytics = prefetchable(async (id: number): Promise<ApiResponse<AssignmentAnalyticsDto>> => {
  const { data, error } = await client.GET('/api/assignments/{id}/analytics', {
    params: { path: { id }, query: localZone() },
  });
  if (error || !data) return apiFailure(error, 'Could not load analytics');
  return { success: true, data, error: null };
});

export const getAssignmentTimeline = prefetchable(async (id: number, page: number, pageSize: number): Promise<ApiResponse<TimelineDto>> => {
  const { data, error } = await client.GET('/api/assignments/{id}/analytics/timeline', {
    params: { path: { id }, query: { page, pageSize } },
  });
  if (error || !data) return apiFailure(error, 'Could not load the timeline');
  return { success: true, data, error: null };
});

/** Every student with their numbers for each step, as a CSV file. */
export async function exportAssignmentAnalytics(id: number): Promise<ApiResponse<GradesFile>> {
  const { data, error, response } = await client.GET('/api/assignments/{id}/analytics/export', {
    params: { path: { id } },
    parseAs: 'blob',
  });
  if (error || !data) return apiFailure(error, 'Could not export analytics');
  const fileName = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1];
  return { success: true, data: { file: data, fileName: fileName ?? 'analytics.csv' }, error: null };
}

export const getStepAnalytics = prefetchable(async (id: number): Promise<ApiResponse<StepAnalyticsDto>> => {
  const { data, error } = await client.GET('/api/steps/{id}/analytics', {
    params: { path: { id }, query: localZone() },
  });
  if (error || !data) return apiFailure(error, 'Could not load analytics');
  return { success: true, data, error: null };
});

export const getCourseAnalytics = prefetchable(async (id: number): Promise<ApiResponse<CourseAnalyticsDto>> => {
  const { data, error } = await client.GET('/api/courses/{id}/analytics', {
    params: { path: { id }, query: localZone() },
  });
  if (error || !data) return apiFailure(error, 'Could not load analytics');
  return { success: true, data, error: null };
});

/**
 * Adds active seconds to the student's time on a step. Nobody waits for it and a lost one is
 * only a minute, so failures are ignored. Closing the tab can lose the last one, since the
 * CSRF token is fetched first; `keepalive` helps once the request itself is on its way.
 */
export async function recordStepActivity(stepId: number, seconds: number): Promise<void> {
  await client
    .POST('/api/steps/{id}/activity', {
      params: { path: { id: stepId } },
      body: { seconds },
      keepalive: true,
    })
    .catch(() => undefined);
}
