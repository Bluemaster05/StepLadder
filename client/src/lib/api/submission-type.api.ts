import { client } from './client-settings/client';
import { getApiErrorMessage } from './errorMessage';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';

export type SubmissionTypeResponseDto = components['schemas']['SubmissionTypeResponseDto'];
export type SubmissionTypeEnum = SubmissionTypeResponseDto['type'];
export type SubmissionTypeListResponse = SubmissionTypeResponseDto[];

export async function getSubmissionTypes(): Promise<ApiResponse<SubmissionTypeListResponse>> {
  const { data, error } = await client.GET('/api/submission-type');
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch submission types'),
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

export async function getSubmissionTypeById(id: number): Promise<ApiResponse<SubmissionTypeResponseDto | null>> {
  const { data, error } = await client.GET('/api/submission-type/{id}', {
    params: { path: { id } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch submission type'),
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
