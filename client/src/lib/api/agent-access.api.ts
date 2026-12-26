import { apiUrl, client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';
import { prefetchable } from './sharedRequest';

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

export const getAgentAccess = prefetchable(async (): Promise<ApiResponse<AgentAccessInfoDto>> => {
  const { data, error } = await client.GET('/api/agent-access');
  if (error || !data) return apiFailure(error, 'Could not load access tokens');
  return { success: true, data, error: null };
});

export async function createApiToken(
  name: string,
  expiresInDays: TokenLifetimeDays
): Promise<ApiResponse<CreatedApiTokenDto>> {
  const { data, error } = await client.POST('/api/agent-access/tokens', {
    body: { name, expiresInDays },
  });
  if (error || !data) return apiFailure(error, 'Could not create access token');
  return { success: true, data, error: null };
}

export async function revokeApiToken(tokenId: number): Promise<ApiResponse<ApiTokenDto>> {
  const { data, error } = await client.POST('/api/agent-access/tokens/{tokenId}/revoke', {
    params: { path: { tokenId } },
  });
  if (error || !data) return apiFailure(error, 'Could not revoke access token');
  return { success: true, data, error: null };
}

/** The starter kit zip for a lab, downloaded with the sign-in cookie. */
export function agentKitUrl(labId: number): string {
  return apiUrl(`/api/agent-access/labs/${labId}/kit`);
}

type AgentActivityDto = components['schemas']['AgentActivityDto'];
type AgentToolCallDto = components['schemas']['AgentToolCallDto'];

export type { AgentActivityDto, AgentToolCallDto };

/**
 * A lab's agent calls, newest first. With `after`: only newer calls, plus the current state
 * of the `refresh` ids (calls shown as still running). With `before`: the calls just older.
 */
export async function getLabAgentActivity(
  labId: number,
  { after, before, refresh = [] }: { after?: number; before?: number; refresh?: number[] } = {}
): Promise<ApiResponse<AgentActivityDto>> {
  const { data, error } = await client.GET('/api/agent-access/labs/{labId}/activity', {
    params: {
      path: { labId },
      query: {
        ...(after !== undefined && { after }),
        ...(before !== undefined && { before }),
        ...(refresh.length > 0 && { refresh: refresh.join(',') }),
      },
    },
  });
  if (error || !data) return apiFailure(error, 'Could not load agent activity');
  return { success: true, data, error: null };
}
