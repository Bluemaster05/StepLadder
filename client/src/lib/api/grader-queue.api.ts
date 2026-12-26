import { client } from './client-settings/client';
import type { components, operations } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';
import { prefetchable } from './sharedRequest';
import type { SubmissionResponseDto } from './submissions.api';

type GraderQueueItemDto = components['schemas']['GraderQueueItemDto'];
type GraderQueueLatestDto = components['schemas']['GraderQueueLatestDto'];
type GraderQueueTotalsDto = components['schemas']['GraderQueueTotalsDto'];
type GraderQueueStudentStepDto = components['schemas']['GraderQueueStudentStepDto'];
type GraderQueueCountsDto = components['schemas']['GraderQueueCountsDto'];
type GraderQueueSort = components['schemas']['GraderQueueSortEnum'];
type GraderQueueState = components['schemas']['GraderQueueStateEnum'];
type GraderQueueDetailDto = Omit<components['schemas']['GraderQueueDetailDto'], 'attempts'> & {
  attempts: SubmissionResponseDto[];
};
type GraderQueueResponseDto = Omit<components['schemas']['GraderQueueResponseDto'], 'first'> & {
  first?: GraderQueueDetailDto | null;
};
type GraderQueueQuery = NonNullable<operations['GraderQueueController_list']['parameters']['query']>;
type GraderQueueScope = NonNullable<operations['GraderQueueController_counts']['parameters']['query']>;

export type {
  GraderQueueItemDto,
  GraderQueueLatestDto,
  GraderQueueResponseDto,
  GraderQueueTotalsDto,
  GraderQueueStudentStepDto,
  GraderQueueCountsDto,
  GraderQueueDetailDto,
  GraderQueueSort,
  GraderQueueState,
  GraderQueueQuery,
  GraderQueueScope,
};

/** One page of work to grade, in courses you teach or TA: a row per student and step. */
export const listGraderQueue = prefetchable(async (query: GraderQueueQuery): Promise<ApiResponse<GraderQueueResponseDto>> => {
  const { data, error } = await client.GET('/api/grader-queue', { params: { query } });
  if (error || !data) return apiFailure(error, 'Could not load submissions');
  return { success: true, data, error: null };
});

/** How many students need grading and have submitted, per step. */
export const getGraderQueueCounts = prefetchable(async (scope: GraderQueueScope = {}): Promise<ApiResponse<GraderQueueCountsDto>> => {
  const { data, error } = await client.GET('/api/grader-queue/counts', { params: { query: scope } });
  if (error || !data) return apiFailure(error, 'Could not load grading counts');
  return { success: true, data, error: null };
});

/** One row with the student's attempts and the step they're for. */
export async function getGraderQueueItem(solutionId: number): Promise<ApiResponse<GraderQueueDetailDto>> {
  const { data, error } = await client.GET('/api/grader-queue/{solutionId}', {
    params: { path: { solutionId } },
  });
  if (error || !data) return apiFailure(error, 'Could not load submission');
  return { success: true, data, error: null };
}
