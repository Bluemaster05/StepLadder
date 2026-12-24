import { client } from './client-settings/client';
import type { components, operations } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';

export type FeedbackType = components['schemas']['FeedbackType'];
export type CreateUserFeedbackDto = components['schemas']['CreateUserFeedbackDto'];
export type UserFeedbackDto = components['schemas']['UserFeedbackDto'];
export type UserFeedbackListResponseDto = components['schemas']['UserFeedbackListResponseDto'];
type UserFeedbackStatusDto = components['schemas']['UserFeedbackStatusDto'];
type UserFeedbackQuery = NonNullable<
  operations['AdminUserFeedbackController_list']['parameters']['query']
>;

/** Whether this server collects feedback about StepLadder. */
export async function getUserFeedbackStatus(): Promise<ApiResponse<UserFeedbackStatusDto>> {
  const { data, error } = await client.GET('/api/user-feedback/status');
  if (error || !data) return apiFailure(error, 'Could not check whether feedback is enabled');
  return { success: true, data, error: null };
}

export async function sendUserFeedback(body: CreateUserFeedbackDto): Promise<ApiResponse<true>> {
  const { error } = await client.POST('/api/user-feedback', { body });
  if (error) return apiFailure(error, 'Could not send feedback');
  return { success: true, data: true, error: null };
}

/** One page of the feedback users sent, newest first (platform admins only). */
export async function listUserFeedback(
  query: UserFeedbackQuery
): Promise<ApiResponse<UserFeedbackListResponseDto>> {
  const { data, error } = await client.GET('/api/admin/user-feedback', { params: { query } });
  if (error || !data) return apiFailure(error, 'Could not load feedback');
  return { success: true, data, error: null };
}

/** Deletes one piece of feedback for good (platform admins only). */
export async function deleteUserFeedback(id: number): Promise<ApiResponse<true>> {
  const { error } = await client.DELETE('/api/admin/user-feedback/{id}', { params: { path: { id } } });
  if (error) return apiFailure(error, 'Could not delete feedback');
  return { success: true, data: true, error: null };
}
