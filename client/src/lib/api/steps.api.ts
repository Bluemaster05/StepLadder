import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';
import { prefetchable } from './sharedRequest';

// Multipart can't carry null, so these send an empty value for "none" (the server reads it as null)
const NULLABLE_FORM_FIELDS = new Set([
  'grader_config_id',
  'max_attempts',
  'min_score',
  'resubmit_cooldown_minutes',
  'grading_delay_minutes',
  'similarity_boilerplate_percent',
  'similarity_threshold_percent',
]);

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
  if (error || !res) return apiFailure(error, 'Could not create step');
  return {
    success: true,
    data: res,
    error: null,
  };
}

export const getSteps = prefetchable(async (assignmentId: number): Promise<ApiResponse<StepListResponse>> => {
  const { data, error } = await client.GET('/api/steps', {
    params: { query: { assignmentId } },
  });
  if (error || !data) return apiFailure(error, 'Could not load steps');
  return {
    success: true,
    data,
    error: null,
  };
});

export const getStepProgress = prefetchable(async (assignmentId: number): Promise<ApiResponse<StepProgressInfoDto>> => {
  const { data, error } = await client.GET('/api/steps/progress/{assignmentId}', {
    params: { path: { assignmentId } },
  });
  if (error || !data) return apiFailure(error, 'Could not load step progress');
  return {
    success: true,
    data,
    error: null,
  };
});

export const getStepById = prefetchable(async (id: number): Promise<ApiResponse<StepResponseDto | null>> => {
  const { data, error } = await client.GET('/api/steps/{id}', {
    params: { path: { id } },
  });
  if (error || !data) return apiFailure(error, 'Could not load step');
  return {
    success: true,
    data,
    error: null,
  };
});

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
  if (error || !res) return apiFailure(error, 'Could not update step');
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
  if (error) return apiFailure(error, 'Could not delete step');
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
  if (error || !data) return apiFailure(error, 'Could not complete step');
  return {
    success: true,
    data,
    error: null,
  };
}
