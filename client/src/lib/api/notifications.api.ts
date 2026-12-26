import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';
import { prefetchable } from './sharedRequest';

export type NotificationSettingsDto = components['schemas']['NotificationSettingsDto'];
export type NotificationPreferenceDto = components['schemas']['NotificationPreferenceDto'];
export type NotificationType = components['schemas']['NotificationType'];

/** The signed-in user's notification emails, and which are on. */
export const getNotificationSettings = prefetchable(async (): Promise<ApiResponse<NotificationSettingsDto>> => {
  const { data, error } = await client.GET('/api/notifications/preferences');
  if (error || !data) return apiFailure(error, 'Could not load notification settings');
  return { success: true, data, error: null };
});

/** Turns notification emails on or off; returns the settings as saved. */
export async function updateNotificationPreferences(
  preferences: { type: NotificationType; enabled: boolean }[],
): Promise<ApiResponse<NotificationSettingsDto>> {
  const { data, error } = await client.PATCH('/api/notifications/preferences', {
    body: { preferences },
  });
  if (error || !data) return apiFailure(error, 'Could not save notification settings');
  return { success: true, data, error: null };
}
