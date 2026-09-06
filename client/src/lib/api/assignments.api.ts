import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';

type AssignmentResponseDto = components['schemas']['AssignmentResponseDto'];
type CreateAssignmentDto = components['schemas']['CreateAssignmentDto'];
type UpdateAssignmentDto = components['schemas']['UpdateAssignmentDto'];

type AssignmentListResponse = AssignmentResponseDto[];

export type { AssignmentResponseDto, CreateAssignmentDto, UpdateAssignmentDto, AssignmentListResponse };

export async function createAssignment(data: CreateAssignmentDto): Promise<ApiResponse<AssignmentResponseDto>> {
  const { data: res, error } = await client.POST('/api/assignments', {
    body: data,
  });
  if (error || !res) {
    return {
      success: false,
      data: null,
      error: {
        message: error?.error ?? 'Failed to create assignment',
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

export async function getAssignments(courseId?: number): Promise<ApiResponse<AssignmentListResponse>> {
  const { data, error } = await client.GET('/api/assignments', {
    params: { query: courseId ? { courseId } : {} },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: error?.error ?? 'Failed to fetch assignments',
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

export async function getAssignmentById(id: number): Promise<ApiResponse<AssignmentResponseDto | null>> {
  const { data, error } = await client.GET('/api/assignments/{id}', {
    params: { path: { id } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: error?.error ?? 'Failed to fetch assignment',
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

export async function updateAssignment(id: number, data: UpdateAssignmentDto): Promise<ApiResponse<AssignmentResponseDto>> {
  const { data: res, error } = await client.PATCH('/api/assignments/{id}', {
    params: { path: { id } },
    body: data,
  });
  if (error || !res) {
    return {
      success: false,
      data: null,
      error: {
        message: error?.error ?? 'Failed to update assignment',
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

export async function deleteAssignment(id: number): Promise<ApiResponse<void>> {
  const { error } = await client.DELETE('/api/assignments/{id}', {
    params: { path: { id } },
  });
  if (error) {
    return {
      success: false,
      data: null,
      error: {
        message: error.error ?? 'Failed to delete assignment',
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
