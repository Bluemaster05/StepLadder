import { client } from './client-settings/client';
import { getApiErrorMessage } from './errorMessage';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';

export type GradingTypeResponseDto = components['schemas']['GradingTypeResponseDto'];
export type GradingTypeEnum = GradingTypeResponseDto['type'];
export type GradingTypeListResponse = GradingTypeResponseDto[];

export async function getGradingTypes(): Promise<ApiResponse<GradingTypeListResponse>> {
  const { data, error } = await client.GET('/api/grading-type');
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch grading types'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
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
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch grading type'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data,
    error: null,
  };
}
