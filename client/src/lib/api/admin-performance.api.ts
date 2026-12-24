import { client } from './client-settings/client';
import type { components, operations } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { getApiErrorMessage } from './errorMessage';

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

function failure<T>(
  body: { message?: unknown; statusCode?: number } | undefined,
  fallback: string
): ApiResponse<T> {
  return {
    success: false,
    data: null,
    error: {
      message: getApiErrorMessage(body, fallback),
      code: body?.statusCode?.toString() ?? '0',
    },
  };
}

export async function getRequestPerformance(
  query: RequestPerformanceQuery
): Promise<ApiResponse<RequestPerformanceDto>> {
  const { data, error } = await client.GET('/api/admin/performance/requests', { params: { query } });
  if (error || !data) return failure(error, 'Could not load response times');
  return { success: true, data, error: null };
}

export async function getEndpointPerformance(
  query: PerformanceRangeQuery
): Promise<ApiResponse<EndpointPerformanceDto[]>> {
  const { data, error } = await client.GET('/api/admin/performance/endpoints', { params: { query } });
  if (error || !data) return failure(error, 'Could not load endpoints');
  return { success: true, data, error: null };
}

export async function updateEndpointLimits(
  body: UpdateEndpointLimitsDto
): Promise<ApiResponse<EndpointLimitsDto>> {
  const { data, error } = await client.PUT('/api/admin/performance/limits', { body });
  if (error || !data) return failure(error, 'Could not save endpoint limits');
  return { success: true, data, error: null };
}

export async function getServerPerformance(
  query: PerformanceRangeQuery
): Promise<ApiResponse<ServerPerformanceDto>> {
  const { data, error } = await client.GET('/api/admin/performance/server', { params: { query } });
  if (error || !data) return failure(error, 'Could not load server load');
  return { success: true, data, error: null };
}
