import { client } from './client-settings/client';
import type { components, operations } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { getApiErrorMessage } from './errorMessage';

type PlatformJobDto = components['schemas']['PlatformJobDto'];
type JobRunDto = components['schemas']['JobRunDto'];
type JobRunListResponseDto = components['schemas']['JobRunListResponseDto'];
type UpdatePlatformJobDto = components['schemas']['UpdatePlatformJobDto'];
type JobRunStatus = components['schemas']['JobRunStatusEnum'];
type JobRunTrigger = components['schemas']['JobRunTriggerEnum'];

type JobRunsQuery = NonNullable<operations['AdminJobsController_runs']['parameters']['query']>;

export type {
  PlatformJobDto,
  JobRunDto,
  JobRunListResponseDto,
  UpdatePlatformJobDto,
  JobRunStatus,
  JobRunTrigger,
  JobRunsQuery,
};

function failure<T>(
  body: { message?: unknown; statusCode?: number } | undefined,
  fallback: string
): ApiResponse<T> {
  return {
    success: false,
    data: null,
    error: {
      message: getApiErrorMessage(body, fallback),
      code: body?.statusCode?.toString() ?? '0',
    },
  };
}

export async function listJobs(): Promise<ApiResponse<PlatformJobDto[]>> {
  const { data, error } = await client.GET('/api/admin/jobs');
  if (error || !data) return failure(error, 'Failed to load jobs');
  return { success: true, data, error: null };
}

export async function getJob(key: string): Promise<ApiResponse<PlatformJobDto>> {
  const { data, error } = await client.GET('/api/admin/jobs/{key}', {
    params: { path: { key } },
  });
  if (error || !data) return failure(error, 'Failed to load the job');
  return { success: true, data, error: null };
}

export async function listJobRuns(
  key: string,
  query: JobRunsQuery
): Promise<ApiResponse<JobRunListResponseDto>> {
  const { data, error } = await client.GET('/api/admin/jobs/{key}/runs', {
    params: { path: { key }, query },
  });
  if (error || !data) return failure(error, 'Failed to load runs');
  return { success: true, data, error: null };
}

export async function runJobNow(key: string): Promise<ApiResponse<JobRunDto>> {
  const { data, error } = await client.POST('/api/admin/jobs/{key}/run', {
    params: { path: { key } },
  });
  if (error || !data) return failure(error, 'Failed to start the job');
  return { success: true, data, error: null };
}

export async function updateJob(
  key: string,
  body: UpdatePlatformJobDto
): Promise<ApiResponse<PlatformJobDto>> {
  const { data, error } = await client.PATCH('/api/admin/jobs/{key}', {
    params: { path: { key } },
    body,
  });
  if (error || !data) return failure(error, 'Failed to save the job');
  return { success: true, data, error: null };
}
