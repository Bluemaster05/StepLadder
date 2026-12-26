import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { prefetchable, sharedRequest } from './sharedRequest';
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
  if (error || !res) return apiFailure(error, 'Could not create assignment');
  return {
    success: true,
    data: res,
    error: null,
  };
}

export const getAssignments = prefetchable(async (courseId?: number): Promise<ApiResponse<AssignmentListResponse>> => {
  const { data, error } = await client.GET('/api/assignments', {
    params: { query: courseId ? { courseId } : {} },
  });
  if (error || !data) return apiFailure(error, 'Could not load assignments');
  return {
    success: true,
    data,
    error: null,
  };
});

export const getAssignmentById = sharedRequest(async (id: number): Promise<ApiResponse<AssignmentResponseDto | null>> => {
  const { data, error } = await client.GET('/api/assignments/{id}', {
    params: { path: { id } },
  });
  if (error || !data) return apiFailure(error, 'Could not load assignment');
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
  if (error || !res) return apiFailure(error, 'Could not update assignment');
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
  if (error) return apiFailure(error, 'Could not delete assignment');
  return {
    success: true,
    data: void 0,
    error: null,
  };
}

/** Your progress on each published assignment you take as a student, and your newest feedback. */
export const getMyProgress = prefetchable(async (courseId?: number): Promise<ApiResponse<MyProgressDto>> => {
  const { data, error } = await client.GET('/api/assignments/progress', {
    params: { query: courseId ? { courseId } : {} },
  });
  if (error || !data) return apiFailure(error, 'Could not load your progress');
  return { success: true, data, error: null };
});

/** One student's progress on every assignment of a course, without the steps. */
export const getStudentCourseProgress = prefetchable(async (courseId: number, studentId: number): Promise<ApiResponse<StudentCourseProgressDto>> => {
  const { data, error } = await client.GET('/api/assignments/students/{studentId}/progress', {
    params: { path: { studentId }, query: { courseId } },
  });
  if (error || !data) return apiFailure(error, 'Could not load student progress');
  return { success: true, data, error: null };
});

export const getAssignmentStudentBreakdown = prefetchable(async (id: number): Promise<ApiResponse<AssignmentStudentBreakdownListResponse>> => {
  const { data, error } = await client.GET('/api/assignments/{id}/students', {
    params: { path: { id } },
  });
  if (error || !data) return apiFailure(error, 'Could not load student progress');
  return {
    success: true,
    data,
    error: null,
  };
});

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
  if (error || !data) return apiFailure(error, 'Could not load student steps');
  return {
    success: true,
    data,
    error: null,
  };
}
