import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { getApiErrorMessage } from './errorMessage';

export interface GradedByUserSummaryDto {
  id: number;
  email: string;
}

type SubmissionResponseDto = components['schemas']['SubmissionResponseDto'] & {
  gradedBy?: GradedByUserSummaryDto | null;
};
type CreateSubmissionDto = Omit<components['schemas']['CreateSubmissionDto'], 'file'> & {
  file?: string;
};
type UpdateSubmissionDto = components['schemas']['UpdateSubmissionDto'];
type CheckoffStepDto = components['schemas']['CheckoffStepDto'];
type GradingStatusResponseDto = components['schemas']['GradingStatusResponseDto'];
type GradingStatus = GradingStatusResponseDto['status'];

export type {
  SubmissionResponseDto,
  CreateSubmissionDto,
  UpdateSubmissionDto,
  CheckoffStepDto,
  GradingStatusResponseDto,
  GradingStatus,
};

export async function createSubmission(data: CreateSubmissionDto, file?: File): Promise<ApiResponse<SubmissionResponseDto>> {
  const formData = new FormData();

  Object.entries(data).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      formData.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
    }
  });

  if (file) {
    formData.append('file', file);
  }

  const { data: res, error } = await client.POST('/api/submissions', {
    body: formData as unknown as components['schemas']['CreateSubmissionDto'],
    query: {},
  });
  if (error || !res) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to create submission'),
        code: error.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data: res,
    error: null,
  };
}

export async function getSubmissionById(id: number): Promise<ApiResponse<SubmissionResponseDto | null>> {
  const { data, error } = await client.GET('/api/submissions/{id}', {
    params: { path: { id } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch submission'),
        code: error.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data,
    error: null,
  };
}

export async function updateSubmission(id: number, data: UpdateSubmissionDto): Promise<ApiResponse<SubmissionResponseDto>> {
  const { data: res, error } = await client.PATCH('/api/submissions/{id}', {
    params: { path: { id } },
    body: data,
  });
  if (error || !res) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to update submission'),
        code: error.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data: res,
    error: null,
  };
}

export async function checkoffSubmission(submissionId: number, data: CheckoffStepDto): Promise<ApiResponse<SubmissionResponseDto>> {
  const { data: res, error } = await client.POST('/api/submissions/checkoff/{submissionId}', {
    params: { path: { submissionId } },
    body: data,
  });
  if (error || !res) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to check off submission'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data: res,
    error: null,
  };
}

export async function deleteSubmission(id: number): Promise<ApiResponse<void>> {
  const { error } = await client.DELETE('/api/submissions/{id}', {
    params: { path: { id } },
  });
  if (error) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to delete submission'),
        code: error.statusCode.toString(),
      },
    };
  }
  return {
    success: true,
    data: void 0,
    error: null,
  };
}

export async function getSubmissionGradingStatus(id: number): Promise<ApiResponse<GradingStatusResponseDto>> {
  const { data, error } = await client.GET('/api/submissions/{id}/status', {
    params: { path: { id } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch grading status'),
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

/** The server refuses more ids than this in one request */
const MAX_STATUS_IDS = 100;

/**
 * Batch version for polling many submissions, e.g. a whole class after a re-run. Ids the user
 * can't see are left out of the result.
 */
export async function getSubmissionGradingStatuses(ids: number[]): Promise<ApiResponse<GradingStatusResponseDto[]>> {
  const batches: number[][] = [];
  for (let start = 0; start < ids.length; start += MAX_STATUS_IDS) {
    batches.push(ids.slice(start, start + MAX_STATUS_IDS));
  }
  const results = await Promise.all(batches.map(fetchGradingStatuses));
  const failed = results.find((res) => !res.success);
  if (failed) return failed;
  return { success: true, data: results.flatMap((res) => res.data ?? []), error: null };
}

async function fetchGradingStatuses(ids: number[]): Promise<ApiResponse<GradingStatusResponseDto[]>> {
  const { data, error } = await client.GET('/api/submissions/status', {
    params: { query: { ids: ids.join(',') } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch grading statuses'),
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

export async function regradeSubmission(id: number): Promise<ApiResponse<SubmissionResponseDto>> {
  const { data, error } = await client.POST('/api/submissions/{id}/regrade', {
    params: { path: { id } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to re-run grading'),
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
