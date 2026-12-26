import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';
import { prefetchable } from './sharedRequest';

export type MailSettingsDto = components['schemas']['MailSettingsDto'];
export type UpdateMailSettingsDto = components['schemas']['UpdateMailSettingsDto'];
export type EmailTemplatePreviewDto = components['schemas']['EmailTemplatePreviewDto'];

/** The mail server settings, without the password (platform admins). */
export const getMailSettings = prefetchable(async (): Promise<ApiResponse<MailSettingsDto>> => {
  const { data, error } = await client.GET('/api/admin/email/settings');
  if (error || !data) return apiFailure(error, 'Could not load mail settings');
  return { success: true, data, error: null };
});

/** Saves the mail server settings. Leave `password` out to keep the saved one. */
export async function updateMailSettings(
  body: UpdateMailSettingsDto,
): Promise<ApiResponse<MailSettingsDto>> {
  const { data, error } = await client.PUT('/api/admin/email/settings', { body });
  if (error || !data) return apiFailure(error, 'Could not save mail settings');
  return { success: true, data, error: null };
}

/** Sends a test email with the saved settings, right away. */
export async function sendTestEmail(to: string): Promise<ApiResponse<{ message: string }>> {
  const { data, error } = await client.POST('/api/admin/email/test', { body: { to } });
  if (error || !data) return apiFailure(error, 'Could not send test email');
  return { success: true, data, error: null };
}

/** Every email the app sends, with a preview made from sample data. */
export const getEmailTemplates = prefetchable(async (): Promise<ApiResponse<EmailTemplatePreviewDto[]>> => {
  const { data, error } = await client.GET('/api/admin/email/templates');
  if (error || !data) return apiFailure(error, 'Could not load email templates');
  return { success: true, data, error: null };
});
