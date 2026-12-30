import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';
import { prefetchable } from './sharedRequest';

export type NotificationDto = components['schemas']['NotificationDto'];
export type NotificationListDto = components['schemas']['NotificationListDto'];
export type UnreadNotificationCountDto = components['schemas']['UnreadNotificationCountDto'];
export type NotificationSettingsDto = components['schemas']['NotificationSettingsDto'];
export type NotificationPreferenceDto = components['schemas']['NotificationPreferenceDto'];
export type NotificationType = components['schemas']['NotificationType'];

export interface NotificationListQuery {
  /** `nextBefore` of the page before */
  before?: number;
  unreadOnly?: boolean;
  limit?: number;
}

/** The signed-in user's notifications, newest first. */
export const listNotifications = prefetchable(
  async (query: NotificationListQuery): Promise<ApiResponse<NotificationListDto>> => {
    const { data, error } = await client.GET('/api/notifications', { params: { query } });
    if (error || !data) return apiFailure(error, 'Could not load notifications');
    return { success: true, data, error: null };
  }
);

export async function getUnreadNotificationCount(): Promise<ApiResponse<UnreadNotificationCountDto>> {
  const { data, error } = await client.GET('/api/notifications/unread-count');
  if (error || !data) return apiFailure(error, 'Could not load notifications');
  return { success: true, data, error: null };
}

export async function markNotificationRead(id: number): Promise<ApiResponse<void>> {
  const { error } = await client.POST('/api/notifications/{id}/read', { params: { path: { id } } });
  if (error) return apiFailure(error, 'Could not mark notification as read');
  return { success: true, data: undefined, error: null };
}

export async function markAllNotificationsRead(): Promise<ApiResponse<void>> {
  const { error } = await client.POST('/api/notifications/read-all');
  if (error) return apiFailure(error, 'Could not mark notifications as read');
  return { success: true, data: undefined, error: null };
}

/** The notifications that apply to the signed-in user, and which are on. */
export const getNotificationSettings = prefetchable(async (): Promise<ApiResponse<NotificationSettingsDto>> => {
  const { data, error } = await client.GET('/api/notifications/preferences');
  if (error || !data) return apiFailure(error, 'Could not load notification settings');
  return { success: true, data, error: null };
});

export type NotificationPreferenceUpdate = components['schemas']['NotificationPreferenceUpdateDto'];

/** Turns notifications on or off; returns the settings as saved. */
export async function updateNotificationPreferences(
  preferences: NotificationPreferenceUpdate[],
): Promise<ApiResponse<NotificationSettingsDto>> {
  const { data, error } = await client.PATCH('/api/notifications/preferences', {
    body: { preferences },
  });
  if (error || !data) return apiFailure(error, 'Could not save notification settings');
  return { success: true, data, error: null };
}
