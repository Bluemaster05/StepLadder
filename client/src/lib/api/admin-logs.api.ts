import { client } from './client-settings/client';
import type { components, operations } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { getApiErrorMessage } from './errorMessage';

type RequestLogListItemDto = components['schemas']['RequestLogListItemDto'];
type RequestLogListResponseDto = components['schemas']['RequestLogListResponseDto'];
type RequestLogDetailDto = components['schemas']['RequestLogDetailDto'];
type AppLogListItemDto = components['schemas']['AppLogListItemDto'];
type AppLogListResponseDto = components['schemas']['AppLogListResponseDto'];
type AppLogDetailDto = components['schemas']['AppLogDetailDto'];
type LoggingSettingsDto = components['schemas']['LoggingSettingsDto'];
type UpdateLoggingSettingsDto = components['schemas']['UpdateLoggingSettingsDto'];
type LogLevel = components['schemas']['LogLevelEnum'];
type LogSource = components['schemas']['LogSourceEnum'];
type RequestLogMode = components['schemas']['RequestLogModeEnum'];

type RequestLogsQuery = NonNullable<
  operations['AdminLogsController_listRequests']['parameters']['query']
>;
type AppLogsQuery = NonNullable<operations['AdminLogsController_listAppLogs']['parameters']['query']>;

export type {
  RequestLogListItemDto,
  RequestLogListResponseDto,
  RequestLogDetailDto,
  AppLogListItemDto,
  AppLogListResponseDto,
  AppLogDetailDto,
  LoggingSettingsDto,
  UpdateLoggingSettingsDto,
  LogLevel,
  LogSource,
  RequestLogMode,
  RequestLogsQuery,
  AppLogsQuery,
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

export async function listRequestLogs(
  query: RequestLogsQuery
): Promise<ApiResponse<RequestLogListResponseDto>> {
  const { data, error } = await client.GET('/api/admin/logs/requests', { params: { query } });
  if (error || !data) return failure(error, 'Could not load request logs');
  return { success: true, data, error: null };
}

export async function getRequestLog(id: number): Promise<ApiResponse<RequestLogDetailDto>> {
  const { data, error } = await client.GET('/api/admin/logs/requests/{id}', {
    params: { path: { id } },
  });
  if (error || !data) return failure(error, 'Could not load request log');
  return { success: true, data, error: null };
}

export async function listAppLogs(query: AppLogsQuery): Promise<ApiResponse<AppLogListResponseDto>> {
  const { data, error } = await client.GET('/api/admin/logs/app', { params: { query } });
  if (error || !data) return failure(error, 'Could not load application logs');
  return { success: true, data, error: null };
}

export async function getAppLog(id: number): Promise<ApiResponse<AppLogDetailDto>> {
  const { data, error } = await client.GET('/api/admin/logs/app/{id}', {
    params: { path: { id } },
  });
  if (error || !data) return failure(error, 'Could not load log entry');
  return { success: true, data, error: null };
}

export async function getLoggingSettings(): Promise<ApiResponse<LoggingSettingsDto>> {
  const { data, error } = await client.GET('/api/admin/logs/settings');
  if (error || !data) return failure(error, 'Could not load logging settings');
  return { success: true, data, error: null };
}

export async function updateLoggingSettings(
  body: UpdateLoggingSettingsDto
): Promise<ApiResponse<LoggingSettingsDto>> {
  const { data, error } = await client.PATCH('/api/admin/logs/settings', { body });
  if (error || !data) return failure(error, 'Could not save logging settings');
  return { success: true, data, error: null };
}
