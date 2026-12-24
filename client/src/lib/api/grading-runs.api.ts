import { apiUrl, client } from './client-settings/client';
import type { components, operations } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { getApiErrorMessage } from './errorMessage';

type GradingRunListItemDto = components['schemas']['GradingRunListItemDto'];
type GradingRunListResponseDto = components['schemas']['GradingRunListResponseDto'];
type GradingRunDetailDto = components['schemas']['GradingRunDetailDto'];
type GradingRunsSummaryDto = components['schemas']['GradingRunsSummaryDto'];
type GradingRunGroupDto = components['schemas']['GradingRunGroupDto'];
type GradingHealthDto = components['schemas']['GradingHealthDto'];
type RerunLatestResponseDto = components['schemas']['RerunLatestResponseDto'];
type GradingRunTrigger = components['schemas']['GradingRunTriggerEnum'];
type GradingRunPhase = components['schemas']['GradingRunPhaseEnum'];
type ActivityStatus = components['schemas']['ActivityStatusEnum'];
type ActivitySummaryDto = components['schemas']['ActivitySummaryDto'];
type ActivityEntryDto = components['schemas']['ActivityEntryDto'];
type WorkspaceChangeDto = components['schemas']['WorkspaceChangeDto'];
type SubmissionDetailDto = components['schemas']['SubmissionDetailDto'];
type SubmissionAttemptDto = components['schemas']['SubmissionAttemptDto'];

type GradingRunsListQuery = NonNullable<
  operations['GradingRunsController_list']['parameters']['query']
>;
type GradingRunsFilterQuery = NonNullable<
  operations['GradingRunsController_summary']['parameters']['query']
>;
type GradingRunGroupsQuery = NonNullable<
  operations['GradingRunsController_groups']['parameters']['query']
>;
type GradingRunsScopeQuery = NonNullable<
  operations['GradingRunsController_health']['parameters']['query']
>;

export type {
  GradingRunListItemDto,
  GradingRunListResponseDto,
  GradingRunDetailDto,
  GradingRunsSummaryDto,
  GradingRunGroupDto,
  GradingHealthDto,
  RerunLatestResponseDto,
  GradingRunTrigger,
  GradingRunPhase,
  ActivityStatus,
  ActivitySummaryDto,
  ActivityEntryDto,
  WorkspaceChangeDto,
  SubmissionDetailDto,
  SubmissionAttemptDto,
  GradingRunsListQuery,
  GradingRunsFilterQuery,
  GradingRunsScopeQuery,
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

export async function listGradingRuns(
  query: GradingRunsListQuery
): Promise<ApiResponse<GradingRunListResponseDto>> {
  const { data, error } = await client.GET('/api/grading-runs', { params: { query } });
  if (error || !data) return failure(error, 'Failed to load grading runs');
  return { success: true, data, error: null };
}

export async function getGradingRunsSummary(
  query: GradingRunsFilterQuery
): Promise<ApiResponse<GradingRunsSummaryDto>> {
  const { data, error } = await client.GET('/api/grading-runs/summary', { params: { query } });
  if (error || !data) return failure(error, 'Failed to load the grading summary');
  return { success: true, data, error: null };
}

/** How grading stands per assignment or step, most recently graded first. */
export async function listGradingRunGroups(
  query: GradingRunGroupsQuery
): Promise<ApiResponse<GradingRunGroupDto[]>> {
  const { data, error } = await client.GET('/api/grading-runs/groups', { params: { query } });
  if (error || !data) return failure(error, 'Failed to load grading runs');
  return { success: true, data, error: null };
}

export async function getGradingHealth(
  query: GradingRunsScopeQuery
): Promise<ApiResponse<GradingHealthDto>> {
  const { data, error } = await client.GET('/api/grading-runs/health', { params: { query } });
  if (error || !data) return failure(error, 'Failed to load grading health');
  return { success: true, data, error: null };
}

export async function getGradingRun(id: number): Promise<ApiResponse<GradingRunDetailDto>> {
  const { data, error } = await client.GET('/api/grading-runs/{id}', {
    params: { path: { id } },
  });
  if (error || !data) return failure(error, 'Failed to load the grading run');
  return { success: true, data, error: null };
}

/** One submission with all of its grading runs and the student's other attempts on the step. */
export async function getSubmissionDetail(
  submissionId: number
): Promise<ApiResponse<SubmissionDetailDto>> {
  const { data, error } = await client.GET('/api/grading-runs/submissions/{submissionId}', {
    params: { path: { submissionId } },
  });
  if (error || !data) return failure(error, 'Failed to load the submission');
  return { success: true, data, error: null };
}

/** Grade each student's latest submission on a step again with its current grader. */
export async function rerunLatest(stepId: number): Promise<ApiResponse<RerunLatestResponseDto>> {
  const { data, error } = await client.POST('/api/grading-runs/rerun-latest', {
    body: { stepId },
  });
  if (error || !data) return failure(error, 'Failed to re-run submissions');
  return { success: true, data, error: null };
}

/** Grade a run's submission again as a new run. Resolves to the new run's id. */
export async function rerunGradingRun(id: number): Promise<ApiResponse<number>> {
  const { data, error } = await client.POST('/api/grading-runs/{id}/rerun', {
    params: { path: { id } },
  });
  if (error || !data) return failure(error, 'Failed to re-run grading');
  return { success: true, data: data.runId, error: null };
}

/** Link that downloads a file a run used. The browser sends the session cookie. */
export function gradingRunFileUrl(id: number, file: 'submission' | 'grader' | 'activity'): string {
  return apiUrl(`/api/grading-runs/${id}/files/${file}`);
}

/** Link that downloads a submission's uploaded zip. */
export function submissionUploadFileUrl(submissionId: number): string {
  return apiUrl(`/api/grading-runs/submissions/${submissionId}/file`);
}
