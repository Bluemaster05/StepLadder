import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';

type SubmissionResponseDto = components['schemas']['SubmissionResponseDto'];
type CreateSubmissionDto = Omit<components['schemas']['CreateSubmissionDto'], 'file'> & {
  file?: string;
};
type UpdateSubmissionDto = components['schemas']['UpdateSubmissionDto'];
type CheckoffStepDto = components['schemas']['CheckoffStepDto'];

type SubmissionListResponse = SubmissionResponseDto[];

export type {
  SubmissionResponseDto,
  CreateSubmissionDto,
  UpdateSubmissionDto,
  CheckoffStepDto,
  SubmissionListResponse,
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
        message: error.error ?? 'Failed to create submission',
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

export async function getSubmissions(): Promise<ApiResponse<SubmissionListResponse>> {
  const { data, error } = await client.GET('/api/submissions');
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: error.error ?? 'Failed to fetch submissions',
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

export async function getSubmissionById(id: number): Promise<ApiResponse<SubmissionResponseDto | null>> {
  const { data, error } = await client.GET('/api/submissions/{id}', {
    params: { path: { id } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: error.error ?? 'Failed to fetch submission',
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
        message: error.error ?? 'Failed to update submission',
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
        message: error?.error ?? 'Failed to check off submission',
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
        message: error.error ?? 'Failed to delete submission',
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
