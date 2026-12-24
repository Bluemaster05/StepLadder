import type { ApiResponse } from './types/ApiResponse.type';
import { getApiErrorMessage } from './errorMessage';

/**
 * A failed ApiResponse from an openapi-fetch error body. Validation errors come as a list;
 * they're kept one per line so forms can show each (split on "\n").
 */
export function apiFailure<T>(
  body: { message?: unknown; statusCode?: number } | undefined,
  fallback: string,
  fallbackStatusCode?: number
): ApiResponse<T> {
  const list = Array.isArray(body?.message)
    ? body.message.filter((m): m is string => typeof m === 'string' && m.trim() !== '')
    : [];
  const code = body?.statusCode ?? fallbackStatusCode;
  return {
    success: false,
    data: null,
    error: {
      message: list.length > 0 ? list.join('\n') : getApiErrorMessage(body, fallback),
      code: code !== undefined ? String(code) : '0',
    },
  };
}
