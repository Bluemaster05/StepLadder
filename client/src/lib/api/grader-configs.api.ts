import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { getApiErrorMessage } from './errorMessage';

type GraderConfigResponseDto = components['schemas']['GraderConfigResponseDto'];
type CreateGraderConfigDto = components['schemas']['CreateGraderConfigDto'];
type UpdateGraderConfigDto = components['schemas']['UpdateGraderConfigDto'];
type GraderConfigUsageStepDto = components['schemas']['GraderConfigUsageStepDto'];
type GraderLimitsDto = components['schemas']['GraderLimitsDto'];
type UpdateGraderLimitsDto = components['schemas']['UpdateGraderLimitsDto'];
type NetworkAccess = components['schemas']['NetworkAccessEnum'];

export type {
  GraderConfigResponseDto,
  CreateGraderConfigDto,
  UpdateGraderConfigDto,
  GraderConfigUsageStepDto,
  GraderLimitsDto,
  UpdateGraderLimitsDto,
  NetworkAccess,
};

function failure<T>(
  body: { message?: unknown; statusCode?: number } | undefined,
  fallback: string
): ApiResponse<T> {
  // Validation errors come as a list; keep one per line so forms can show each
  const list = Array.isArray(body?.message)
    ? body.message.filter((m): m is string => typeof m === 'string')
    : [];
  return {
    success: false,
    data: null,
    error: {
      message: list.length > 0 ? list.join('\n') : getApiErrorMessage(body, fallback),
      code: body?.statusCode?.toString() ?? '0',
    },
  };
}

export async function listGraderConfigs(): Promise<ApiResponse<GraderConfigResponseDto[]>> {
  const { data, error } = await client.GET('/api/grader-configs');
  if (error || !data) return failure(error, 'Failed to load grader configs');
  return { success: true, data, error: null };
}

export async function getGraderConfig(id: number): Promise<ApiResponse<GraderConfigResponseDto>> {
  const { data, error } = await client.GET('/api/grader-configs/{id}', { params: { path: { id } } });
  if (error || !data) return failure(error, 'Failed to load the grader config');
  return { success: true, data, error: null };
}

export async function getGraderConfigUsage(id: number): Promise<ApiResponse<GraderConfigUsageStepDto[]>> {
  const { data, error } = await client.GET('/api/grader-configs/{id}/usage', {
    params: { path: { id } },
  });
  if (error || !data) return failure(error, 'Failed to load where the config is used');
  return { success: true, data, error: null };
}

export async function createGraderConfig(
  body: CreateGraderConfigDto
): Promise<ApiResponse<GraderConfigResponseDto>> {
  const { data, error } = await client.POST('/api/grader-configs', { body });
  if (error || !data) return failure(error, 'Failed to create the grader config');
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
  if (error || !data) return failure(error, 'Failed to save the grader config');
  return { success: true, data, error: null };
}

export async function duplicateGraderConfig(id: number): Promise<ApiResponse<GraderConfigResponseDto>> {
  const { data, error } = await client.POST('/api/grader-configs/{id}/duplicate', {
    params: { path: { id } },
  });
  if (error || !data) return failure(error, 'Failed to copy the grader config');
  return { success: true, data, error: null };
}

export async function deleteGraderConfig(id: number): Promise<ApiResponse<void>> {
  const { error } = await client.DELETE('/api/grader-configs/{id}', { params: { path: { id } } });
  if (error) return failure(error, 'Failed to delete the grader config');
  return { success: true, data: undefined, error: null };
}

export async function getGraderLimits(): Promise<ApiResponse<GraderLimitsDto>> {
  const { data, error } = await client.GET('/api/grader-configs/limits');
  if (error || !data) return failure(error, 'Failed to load grading limits');
  return { success: true, data, error: null };
}

export async function updateGraderLimits(
  body: UpdateGraderLimitsDto
): Promise<ApiResponse<GraderLimitsDto>> {
  const { data, error } = await client.PATCH('/api/grader-configs/limits', { body });
  if (error || !data) return failure(error, 'Failed to save grading limits');
  return { success: true, data, error: null };
}

type GraderConfigExportDto = components['schemas']['GraderConfigExportDto'];
export type { GraderConfigExportDto };

/** The config as a JSON file (format "stepladder-grader-config"). */
export async function exportGraderConfig(id: number): Promise<ApiResponse<GraderConfigExportDto>> {
  const { data, error } = await client.GET('/api/grader-configs/{id}/export', {
    params: { path: { id } },
  });
  if (error || !data) return failure(error, 'Failed to export the grader config');
  return { success: true, data, error: null };
}

/** Creates a new config from an exported file. The server checks every field. */
export async function importGraderConfig(
  file: GraderConfigExportDto
): Promise<ApiResponse<GraderConfigResponseDto>> {
  const { data, error } = await client.POST('/api/grader-configs/import', { body: file });
  if (error || !data) return failure(error, 'Failed to import the grader config');
  return { success: true, data, error: null };
}
