import { client } from './client-settings/client';
import { getApiErrorMessage } from './errorMessage';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { sharedRequest } from './sharedRequest';
import { apiFailure } from './apiFailure';

type AssignmentResponseDto = components['schemas']['AssignmentResponseDto'];
type CreateAssignmentDto = components['schemas']['CreateAssignmentDto'];
type UpdateAssignmentDto = components['schemas']['UpdateAssignmentDto'];
type AssignmentStudentBreakdownDto = components['schemas']['AssignmentStudentBreakdownDto'];
type StudentAssignmentProgressResponseDto = components['schemas']['StudentAssignmentProgressResponseDto'];
type StudentStepDetailDto = components['schemas']['StudentStepDetailDto'];
type StudentStepSubmissionDto = components['schemas']['StudentStepSubmissionDto'];
type StudentSummaryDto = components['schemas']['StudentSummaryDto'];
type AssignmentProgressDto = components['schemas']['AssignmentProgressDto'];
type LatestFeedbackDto = components['schemas']['LatestFeedbackDto'];
type MyProgressDto = components['schemas']['MyProgressDto'];
type StudentCourseProgressDto = components['schemas']['StudentCourseProgressDto'];

type AssignmentListResponse = AssignmentResponseDto[];
type AssignmentStudentBreakdownListResponse = AssignmentStudentBreakdownDto[];

export type {
  AssignmentResponseDto,
  CreateAssignmentDto,
  UpdateAssignmentDto,
  AssignmentListResponse,
  AssignmentStudentBreakdownDto,
  StudentAssignmentProgressResponseDto,
  StudentStepDetailDto,
  StudentStepSubmissionDto,
  StudentSummaryDto,
  AssignmentProgressDto,
  LatestFeedbackDto,
  MyProgressDto,
  StudentCourseProgressDto,
  AssignmentStudentBreakdownListResponse,
};

export async function createAssignment(data: CreateAssignmentDto): Promise<ApiResponse<AssignmentResponseDto>> {
  const { data: res, error } = await client.POST('/api/assignments', {
    body: data,
  });
  if (error || !res) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to create assignment'),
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
        message: getApiErrorMessage(error, 'Failed to fetch assignments'),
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

export const getAssignmentById = sharedRequest(async (id: number): Promise<ApiResponse<AssignmentResponseDto | null>> => {
  const { data, error } = await client.GET('/api/assignments/{id}', {
    params: { path: { id } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch assignment'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data,
    error: null,
  };
});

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
        message: getApiErrorMessage(error, 'Failed to update assignment'),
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
        message: getApiErrorMessage(error, 'Failed to delete assignment'),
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

/** Your progress on each published assignment you take as a student, and your newest feedback. */
export async function getMyProgress(courseId?: number): Promise<ApiResponse<MyProgressDto>> {
  const { data, error } = await client.GET('/api/assignments/progress', {
    params: { query: courseId ? { courseId } : {} },
  });
  if (error || !data) return apiFailure(error, 'Failed to load your progress');
  return { success: true, data, error: null };
}

/** One student's progress on every assignment of a course, without the steps. */
export async function getStudentCourseProgress(
  courseId: number,
  studentId: number,
): Promise<ApiResponse<StudentCourseProgressDto>> {
  const { data, error } = await client.GET('/api/assignments/students/{studentId}/progress', {
    params: { path: { studentId }, query: { courseId } },
  });
  if (error || !data) return apiFailure(error, "Failed to load the student's progress");
  return { success: true, data, error: null };
}

export async function getAssignmentStudentBreakdown(
  id: number,
): Promise<ApiResponse<AssignmentStudentBreakdownListResponse>> {
  const { data, error } = await client.GET('/api/assignments/{id}/students', {
    params: { path: { id } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch assignment student breakdown'),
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

export async function getStudentAssignmentSteps(
  assignmentId: number,
  studentId: number,
): Promise<ApiResponse<StudentAssignmentProgressResponseDto>> {
  const { data, error } = await client.GET(
    '/api/assignments/{id}/students/{studentId}/steps',
    {
      params: { path: { id: assignmentId, studentId } },
    },
  );
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch student assignment steps'),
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
