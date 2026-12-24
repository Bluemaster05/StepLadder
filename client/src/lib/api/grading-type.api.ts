import { client } from './client-settings/client';
import { apiFailure } from './apiFailure';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';

export type GradingTypeResponseDto = components['schemas']['GradingTypeResponseDto'];
export type GradingTypeEnum = GradingTypeResponseDto['type'];
export type GradingTypeListResponse = GradingTypeResponseDto[];

export async function getGradingTypes(): Promise<ApiResponse<GradingTypeListResponse>> {
  const { data, error } = await client.GET('/api/grading-type');
  if (error || !data) return apiFailure(error, 'Failed to fetch grading types');
  return {
    success: true,
    data,
    error: null,
  };
}

export async function getGradingTypeById(id: number): Promise<ApiResponse<GradingTypeResponseDto | null>> {
  const { data, error } = await client.GET('/api/grading-type/{id}', {
    params: { path: { id } },
  });
  if (error || !data) return apiFailure(error, 'Failed to fetch grading type');
  return {
    success: true,
    data,
    error: null,
  };
}
