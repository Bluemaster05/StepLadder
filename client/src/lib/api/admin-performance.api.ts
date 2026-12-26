import { client } from './client-settings/client';
import type { components, operations } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure as failure } from './apiFailure';
import { prefetchable } from './sharedRequest';

type LatencyDto = components['schemas']['LatencyDto'];
type LatencyBucketDto = components['schemas']['LatencyBucketDto'];
type RequestPerformanceDto = components['schemas']['RequestPerformanceDto'];
type EndpointPerformanceDto = components['schemas']['EndpointPerformanceDto'];
type EndpointLimitsDto = components['schemas']['EndpointLimitsDto'];
type UpdateEndpointLimitsDto = components['schemas']['UpdateEndpointLimitsDto'];
type ServerBucketDto = components['schemas']['ServerBucketDto'];
type ServerPerformanceDto = components['schemas']['ServerPerformanceDto'];

type RequestPerformanceQuery = NonNullable<
  operations['AdminPerformanceController_requests']['parameters']['query']
>;
type PerformanceRangeQuery = NonNullable<
  operations['AdminPerformanceController_server']['parameters']['query']
>;

export type {
  LatencyDto,
  LatencyBucketDto,
  RequestPerformanceDto,
  EndpointPerformanceDto,
  EndpointLimitsDto,
  UpdateEndpointLimitsDto,
  ServerBucketDto,
  ServerPerformanceDto,
  RequestPerformanceQuery,
  PerformanceRangeQuery,
};

export const getRequestPerformance = prefetchable(async (query: RequestPerformanceQuery): Promise<ApiResponse<RequestPerformanceDto>> => {
  const { data, error } = await client.GET('/api/admin/performance/requests', { params: { query } });
  if (error || !data) return failure(error, 'Could not load response times');
  return { success: true, data, error: null };
});

export const getEndpointPerformance = prefetchable(async (query: PerformanceRangeQuery): Promise<ApiResponse<EndpointPerformanceDto[]>> => {
  const { data, error } = await client.GET('/api/admin/performance/endpoints', { params: { query } });
  if (error || !data) return failure(error, 'Could not load endpoints');
  return { success: true, data, error: null };
});

export async function updateEndpointLimits(
  body: UpdateEndpointLimitsDto
): Promise<ApiResponse<EndpointLimitsDto>> {
  const { data, error } = await client.PUT('/api/admin/performance/limits', { body });
  if (error || !data) return failure(error, 'Could not save endpoint limits');
  return { success: true, data, error: null };
}

export const getServerPerformance = prefetchable(async (query: PerformanceRangeQuery): Promise<ApiResponse<ServerPerformanceDto>> => {
  const { data, error } = await client.GET('/api/admin/performance/server', { params: { query } });
  if (error || !data) return failure(error, 'Could not load server load');
  return { success: true, data, error: null };
});
