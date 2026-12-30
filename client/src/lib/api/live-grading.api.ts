import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';
import { prefetchable } from './sharedRequest';

export type LiveGradingDto = components['schemas']['LiveGradingDto'];
export type LiveSubmissionDto = components['schemas']['LiveSubmissionDto'];
export type LiveCooldownDto = components['schemas']['LiveCooldownDto'];

/** What is happening to an assignment's submissions right now. */
export const getLiveGrading = prefetchable(async (assignmentId: number): Promise<ApiResponse<LiveGradingDto>> => {
  const { data, error } = await client.GET('/api/assignments/{id}/live-grading', {
    params: { path: { id: assignmentId } },
  });
  if (error || !data) return apiFailure(error, 'Could not load live grading');
  return { success: true, data, error: null };
});

/** Grade a submission now instead of when its step's grading delay ends. */
export async function startGrading(submissionId: number): Promise<ApiResponse<true>> {
  const { error } = await client.POST('/api/submissions/{id}/start-grading', {
    params: { path: { id: submissionId } },
  });
  if (error) return apiFailure(error, 'Could not start grading');
  return { success: true, data: true, error: null };
}

/** Let a student submit a step again without waiting out its cooldown. */
export async function resetCooldown(stepId: number, studentId: number): Promise<ApiResponse<true>> {
  const { error } = await client.DELETE('/api/steps/{id}/students/{studentId}/cooldown', {
    params: { path: { id: stepId, studentId } },
  });
  if (error) return apiFailure(error, 'Could not reset cooldown');
  return { success: true, data: true, error: null };
}
