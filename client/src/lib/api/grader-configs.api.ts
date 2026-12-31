import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';
import { prefetchable } from './sharedRequest';

type GraderConfigResponseDto = components['schemas']['GraderConfigResponseDto'];
type CreateGraderConfigDto = components['schemas']['CreateGraderConfigDto'];
type UpdateGraderConfigDto = components['schemas']['UpdateGraderConfigDto'];
type GraderConfigUsageStepDto = components['schemas']['GraderConfigUsageStepDto'];
type GraderConfigUsageDto = components['schemas']['GraderConfigUsageDto'];
type GraderLimitsDto = components['schemas']['GraderLimitsDto'];
type HostResourcesDto = components['schemas']['HostResourcesDto'];
type CapacityRecommendationDto = components['schemas']['CapacityRecommendationDto'];
type GraderImageDto = components['schemas']['GraderImageDto'];
type UpdateGraderLimitsDto = components['schemas']['UpdateGraderLimitsDto'];
type NetworkAccess = components['schemas']['NetworkAccessEnum'];
type StepGraderState = components['schemas']['StepGraderStateEnum'];
type CheckConfirmationDto = components['schemas']['CheckConfirmationDto'];
type CheckConfirmationsDto = components['schemas']['CheckConfirmationsDto'];

export type {
  GraderConfigResponseDto,
  CreateGraderConfigDto,
  UpdateGraderConfigDto,
  GraderConfigUsageStepDto,
  GraderConfigUsageDto,
  GraderLimitsDto,
  HostResourcesDto,
  CapacityRecommendationDto,
  GraderImageDto,
  UpdateGraderLimitsDto,
  NetworkAccess,
  StepGraderState,
  CheckConfirmationDto,
  CheckConfirmationsDto,
};

export const listGraderConfigs = prefetchable(async (): Promise<ApiResponse<GraderConfigResponseDto[]>> => {
  const { data, error } = await client.GET('/api/grader-configs');
  if (error || !data) return apiFailure(error, 'Could not load grader configs');
  return { success: true, data, error: null };
});

export const getGraderConfig = prefetchable(async (id: number): Promise<ApiResponse<GraderConfigResponseDto>> => {
  const { data, error } = await client.GET('/api/grader-configs/{id}', { params: { path: { id } } });
  if (error || !data) return apiFailure(error, 'Could not load grader config');
  return { success: true, data, error: null };
});

/** One page of the steps that grade with a config. */
export const getGraderConfigUsage = prefetchable(async (
  id: number,
  query: { page?: number; pageSize?: number } = {}
): Promise<ApiResponse<GraderConfigUsageDto>> => {
  const { data, error } = await client.GET('/api/grader-configs/{id}/usage', {
    params: { path: { id }, query },
  });
  if (error || !data) return apiFailure(error, 'Could not load grader config usage');
  return { success: true, data, error: null };
});

/** Platform admins and viewers: steps graded on a teacher's word about files the check couldn't test. */
export const listCheckConfirmations = prefetchable(async (query: {
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<ApiResponse<CheckConfirmationsDto>> => {
  const { data, error } = await client.GET('/api/grader-configs/check-confirmations', { params: { query } });
  if (error || !data) return apiFailure(error, 'Could not load grader check confirmations');
  return { success: true, data, error: null };
});

export async function createGraderConfig(
  body: CreateGraderConfigDto
): Promise<ApiResponse<GraderConfigResponseDto>> {
  const { data, error } = await client.POST('/api/grader-configs', { body });
  if (error || !data) return apiFailure(error, 'Could not create grader config');
  return { success: true, data, error: null };
}

export async function updateGraderConfig(
  id: number,
  body: UpdateGraderConfigDto
): Promise<ApiResponse<GraderConfigResponseDto>> {
  const { data, error } = await client.PATCH('/api/grader-configs/{id}', {
    params: { path: { id } },
    body,
  });
  if (error || !data) return apiFailure(error, 'Could not save grader config');
  return { success: true, data, error: null };
}

export async function duplicateGraderConfig(id: number): Promise<ApiResponse<GraderConfigResponseDto>> {
  const { data, error } = await client.POST('/api/grader-configs/{id}/duplicate', {
    params: { path: { id } },
  });
  if (error || !data) return apiFailure(error, 'Could not duplicate grader config');
  return { success: true, data, error: null };
}

export async function deleteGraderConfig(id: number): Promise<ApiResponse<void>> {
  const { error } = await client.DELETE('/api/grader-configs/{id}', { params: { path: { id } } });
  if (error) return apiFailure(error, 'Could not delete grader config');
  return { success: true, data: undefined, error: null };
}

export const getGraderLimits = prefetchable(async (): Promise<ApiResponse<GraderLimitsDto>> => {
  const { data, error } = await client.GET('/api/grader-configs/limits');
  if (error || !data) return apiFailure(error, 'Could not load grading limits');
  return { success: true, data, error: null };
});

export async function updateGraderLimits(
  body: UpdateGraderLimitsDto
): Promise<ApiResponse<GraderLimitsDto>> {
  const { data, error } = await client.PATCH('/api/grader-configs/limits', { body });
  if (error || !data) return apiFailure(error, 'Could not save grading limits');
  return { success: true, data, error: null };
}

type GraderConfigExportDto = components['schemas']['GraderConfigExportDto'];
export type { GraderConfigExportDto };

/** The config as a JSON file (format "stepladder-grader-config"). */
export async function exportGraderConfig(id: number): Promise<ApiResponse<GraderConfigExportDto>> {
  const { data, error } = await client.GET('/api/grader-configs/{id}/export', {
    params: { path: { id } },
  });
  if (error || !data) return apiFailure(error, 'Could not export grader config');
  return { success: true, data, error: null };
}

/** Creates a new config from an exported file. The server checks every field. */
export async function importGraderConfig(
  file: GraderConfigExportDto
): Promise<ApiResponse<GraderConfigResponseDto>> {
  const { data, error } = await client.POST('/api/grader-configs/import', { body: file });
  if (error || !data) return apiFailure(error, 'Could not import grader config');
  return { success: true, data, error: null };
}
