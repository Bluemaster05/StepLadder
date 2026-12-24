import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';

export type GradeOverrideDto = components['schemas']['GradeOverrideDto'];

const SAVE_FAILED = 'Could not update the grade. Try again.';

/** Set a student's grade on a step, or with null go back to the one their attempts earned. */
export async function overrideStepGrade(
  stepId: number,
  studentId: number,
  grade: number | null
): Promise<ApiResponse<true>> {
  const params = { path: { id: stepId, studentId } };
  const url = '/api/steps/{id}/students/{studentId}/grade-override';
  const { error } =
    grade === null
      ? await client.DELETE(url, { params })
      : await client.PUT(url, { params, body: { grade } });
  if (error) return apiFailure(error, SAVE_FAILED);
  return { success: true, data: true, error: null };
}

/** Set a student's grade on an assignment, or with null go back to the sum of its steps. */
export async function overrideAssignmentGrade(
  assignmentId: number,
  studentId: number,
  grade: number | null
): Promise<ApiResponse<true>> {
  const params = { path: { id: assignmentId, studentId } };
  const url = '/api/assignments/{id}/students/{studentId}/grade-override';
  const { error } =
    grade === null
      ? await client.DELETE(url, { params })
      : await client.PUT(url, { params, body: { grade } });
  if (error) return apiFailure(error, SAVE_FAILED);
  return { success: true, data: true, error: null };
}
