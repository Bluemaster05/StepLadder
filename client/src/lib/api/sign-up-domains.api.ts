import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';
import { prefetchable } from './sharedRequest';

export type SignUpSettingsDto = components['schemas']['SignUpSettingsDto'];
export type SignUpDomainDto = components['schemas']['SignUpDomainDto'];

/** The email domains people may sign up with (platform admins). */
export const getSignUpSettings = prefetchable(async (): Promise<ApiResponse<SignUpSettingsDto>> => {
  const { data, error } = await client.GET('/api/admin/sign-up');
  if (error || !data) return apiFailure(error, 'Could not load sign-up domains');
  return { success: true, data, error: null };
});

export async function addSignUpDomain(domain: string): Promise<ApiResponse<SignUpDomainDto>> {
  const { data, error } = await client.POST('/api/admin/sign-up/domains', { body: { domain } });
  if (error || !data) return apiFailure(error, 'Could not add domain');
  return { success: true, data, error: null };
}

export async function removeSignUpDomain(id: number): Promise<ApiResponse<true>> {
  const { error } = await client.DELETE('/api/admin/sign-up/domains/{id}', { params: { path: { id } } });
  if (error) return apiFailure(error, 'Could not remove domain');
  return { success: true, data: true, error: null };
}
