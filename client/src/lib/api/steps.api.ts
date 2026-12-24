import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { getApiErrorMessage } from './errorMessage';

// Multipart can't carry null, so these send an empty value for "none" (the server reads it as null)
const NULLABLE_FORM_FIELDS = new Set(['grader_config_id', 'max_attempts']);

function appendStepFields(formData: FormData, data: object) {
  Object.entries(data).forEach(([key, value]) => {
    if (value === null && NULLABLE_FORM_FIELDS.has(key)) {
      formData.append(key, '');
    } else if (value !== undefined && value !== null) {
      formData.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
    }
  });
}

type StepResponseDto = components['schemas']['StepResponseDto'] & {
  title?: string;
  isDraft?: boolean;
};
type CreateStepDto = Omit<
  components['schemas']['CreateStepDto'],
  'title' | 'points' | 'submission_type_id' | 'grading_type_id'
> & {
  title?: string;
  points?: number;
  submission_type_id?: number;
  grading_type_id?: number;
  is_draft?: boolean;
};
type UpdateStepDto = components['schemas']['UpdateStepDto'] & {
  title?: string;
  is_draft?: boolean;
};
type StepProgressInfoDto = components['schemas']['StepProgressInfoDto'];
type StepProgressEntryDto = components['schemas']['StepProgressEntryDto'];
type StepAttemptDto = components['schemas']['StepAttemptDto'];

type StepListResponse = StepResponseDto[];
type StepContentType = NonNullable<StepResponseDto['contentType']>;
type StepCompletionCriterion = NonNullable<CreateStepDto['completion_criterion']>;

export type {
  StepResponseDto,
  CreateStepDto,
  UpdateStepDto,
  StepProgressInfoDto,
  StepProgressEntryDto,
  StepAttemptDto,
  StepListResponse,
  StepContentType,
  StepCompletionCriterion,
};

export async function createStep(data: CreateStepDto, file?: File): Promise<ApiResponse<StepResponseDto>> {
  const formData = new FormData();
  appendStepFields(formData, data);

  if (file) {
    formData.append('file', file);
  }

  const { data: res, error } = await client.POST('/api/steps', {
    body: formData as unknown as components['schemas']['CreateStepDto'],
    query: {},
  });
  if (error || !res) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to create step'),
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

export async function getSteps(assignmentId: number): Promise<ApiResponse<StepListResponse>> {
  const { data, error } = await client.GET('/api/steps', {
    params: { query: { assignmentId } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch steps'),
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

export async function getStepProgress(assignmentId: number): Promise<ApiResponse<StepProgressInfoDto>> {
  const { data, error } = await client.GET('/api/steps/progress/{assignmentId}', {
    params: { path: { assignmentId } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch step progress'),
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

export async function getStepById(id: number): Promise<ApiResponse<StepResponseDto | null>> {
  const { data, error } = await client.GET('/api/steps/{id}', {
    params: { path: { id } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch step'),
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

export async function updateStep(id: number, data: UpdateStepDto, file?: File): Promise<ApiResponse<StepResponseDto>> {
  const formData = new FormData();
  appendStepFields(formData, data);

  if (file) {
    formData.append('file', file);
  }

  const { data: res, error } = await client.PATCH('/api/steps/{id}', {
    params: { path: { id } },
    body: formData as unknown as components['schemas']['UpdateStepDto'],
    query: {},
  });
  if (error || !res) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to update step'),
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

export async function deleteStep(id: number): Promise<ApiResponse<void>> {
  const { error } = await client.DELETE('/api/steps/{id}', {
    params: { path: { id } },
  });
  if (error) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to delete step'),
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

export async function completeStep(id: number): Promise<ApiResponse<{ success: boolean; isComplete: boolean }>> {
  const { data, error } = await client.POST('/api/steps/{id}/complete', {
    params: { path: { id } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to complete step'),
        code: error?.statusCode?.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data,
    error: null,
  };
}
