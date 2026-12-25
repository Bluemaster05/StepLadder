import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';

export type AttemptOverrideDto = components['schemas']['AttemptOverrideDto'];
export type DueDateOverrideDto = components['schemas']['DueDateOverrideDto'];

const ATTEMPTS_FAILED = 'Could not update extra attempts. Try again.';
const DUE_DATE_FAILED = 'Could not update the due date. Try again.';

/** Grant extra attempts to a student on a step, or with null remove the override. */
export async function overrideStepAttempts(
  stepId: number,
  studentId: number,
  extraAttempts: number | null
): Promise<ApiResponse<true>> {
  const params = { path: { id: stepId, studentId } };
  const url = '/api/steps/{id}/students/{studentId}/attempt-override';
  const { error } =
    extraAttempts === null
      ? await client.DELETE(url, { params })
      : await client.PUT(url, { params, body: { extraAttempts } });
  if (error) return apiFailure(error, ATTEMPTS_FAILED);
  return { success: true, data: true, error: null };
}

/** Set a custom due date for a student on an assignment, or with null remove the override. */
export async function overrideAssignmentDueDate(
  assignmentId: number,
  studentId: number,
  dueDate: string | null
): Promise<ApiResponse<true>> {
  const params = { path: { id: assignmentId, studentId } };
  const url = '/api/assignments/{id}/students/{studentId}/due-date-override';
  const { error } =
    dueDate === null
      ? await client.DELETE(url, { params })
      : await client.PUT(url, { params, body: { dueDate } });
  if (error) return apiFailure(error, DUE_DATE_FAILED);
  return { success: true, data: true, error: null };
}
