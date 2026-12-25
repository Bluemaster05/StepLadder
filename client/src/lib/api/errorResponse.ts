import type { ApiErrorBody } from './errorMessage';

function jsonResponse(status: number, body: ApiErrorBody): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * Stands in for the response when fetch throws (API down, network dropped), so wrappers get
 * an `error` body like any other failure instead of a rejected promise. Its `statusCode` is 0,
 * since there was no response.
 */
export function unreachableResponse(message: string): Response {
  return jsonResponse(503, { statusCode: 0, message });
}

/**
 * A failed response with a body the wrappers can rely on. Only the API's own errors are JSON
 * with a `statusCode`: a reverse proxy answers with an HTML page or nothing at all, and
 * openapi-fetch reports an empty error body as no error, so a failed save looked saved.
 */
export async function withErrorBody(response: Response): Promise<Response> {
  if (response.ok) return response;
  let body: ApiErrorBody = {};
  try {
    const parsed: unknown = JSON.parse(await response.text());
    if (typeof parsed === 'object' && parsed !== null) body = parsed;
  } catch {
    // Not JSON: only the status says anything
  }
  return jsonResponse(response.status, { ...body, statusCode: response.status });
}
