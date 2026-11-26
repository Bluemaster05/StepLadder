import { apiUrl, client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';

type AgentAccessInfoDto = components['schemas']['AgentAccessInfoDto'];
type ApiTokenDto = components['schemas']['ApiTokenDto'];
type CreatedApiTokenDto = components['schemas']['CreatedApiTokenDto'];
/** How long a new token lasts: one of the choices the API offers. */
type TokenLifetimeDays = components['schemas']['CreateApiTokenDto']['expiresInDays'];

const LIFETIMES: readonly number[] = [30, 90, 365] satisfies TokenLifetimeDays[];

export function isTokenLifetime(days: number): days is TokenLifetimeDays {
  return LIFETIMES.includes(days);
}

export type { AgentAccessInfoDto, ApiTokenDto, CreatedApiTokenDto, TokenLifetimeDays };

export async function getAgentAccess(): Promise<ApiResponse<AgentAccessInfoDto>> {
  const { data, error } = await client.GET('/api/agent-access');
  if (error || !data) return apiFailure(error, 'Failed to load your access tokens');
  return { success: true, data, error: null };
}

export async function createApiToken(
  name: string,
  expiresInDays: TokenLifetimeDays
): Promise<ApiResponse<CreatedApiTokenDto>> {
  const { data, error } = await client.POST('/api/agent-access/tokens', {
    body: { name, expiresInDays },
  });
  if (error || !data) return apiFailure(error, 'Failed to make the token');
  return { success: true, data, error: null };
}

export async function revokeApiToken(tokenId: number): Promise<ApiResponse<ApiTokenDto>> {
  const { data, error } = await client.POST('/api/agent-access/tokens/{tokenId}/revoke', {
    params: { path: { tokenId } },
  });
  if (error || !data) return apiFailure(error, 'Failed to revoke the token');
  return { success: true, data, error: null };
}

/** The starter kit zip for a lab, downloaded with the sign-in cookie. */
export function agentKitUrl(labId: number): string {
  return apiUrl(`/api/agent-access/labs/${labId}/kit`);
}
