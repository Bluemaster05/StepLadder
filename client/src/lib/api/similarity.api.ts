import { client } from './client-settings/client';
import type { components, operations } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';
import { prefetchable } from './sharedRequest';

export type SimilaritySummaryDto = components['schemas']['SimilaritySummaryDto'];
export type SimilarityStepSummaryDto = components['schemas']['SimilarityStepSummaryDto'];
export type SimilarityGroupDto = components['schemas']['SimilarityGroupDto'];
export type SimilarityGroupsDto = components['schemas']['SimilarityGroupsDto'];
export type SimilarityGroupMemberDto = components['schemas']['SimilarityGroupMemberDto'];
export type SimilarityMemberDto = components['schemas']['SimilarityMemberDto'];
export type SimilarityComparisonDto = components['schemas']['SimilarityComparisonDto'];
export type SimilarityFilePairDto = components['schemas']['SimilarityFilePairDto'];
export type SimilarityFileComparisonDto = components['schemas']['SimilarityFileComparisonDto'];
export type SimilarityFileSideDto = components['schemas']['SimilarityFileSideDto'];
export type SimilarityStudentDto = components['schemas']['SimilarityStudentDto'];
export type SolutionSimilarityDto = components['schemas']['SolutionSimilarityDto'];
export type SolutionSimilarityFlagDto = components['schemas']['SolutionSimilarityFlagDto'];
export type SimilarityFlagStatus = components['schemas']['SimilarityFlagStatusEnum'];
export type SimilarityFlagSource = components['schemas']['SimilarityFlagSourceEnum'];
export type SimilarityMatchType = components['schemas']['SimilarityMatchTypeEnum'];
export type SimilarityGroupsQuery = NonNullable<
  operations['SimilarityController_groups']['parameters']['query']
>;

/** Open flags and the last scan per step, for the assignment's teacher and TAs. */
export const getSimilaritySummary = prefetchable(async (assignmentId: number): Promise<ApiResponse<SimilaritySummaryDto>> => {
  const { data, error } = await client.GET('/api/similarity/assignments/{assignmentId}/summary', {
    params: { path: { assignmentId } },
  });
  if (error || !data) return apiFailure(error, 'Could not load similarity checks');
  return { success: true, data, error: null };
});

export const listSimilarityGroups = prefetchable(async (assignmentId: number, query: SimilarityGroupsQuery): Promise<ApiResponse<SimilarityGroupsDto>> => {
  const { data, error } = await client.GET('/api/similarity/assignments/{assignmentId}/groups', {
    params: { path: { assignmentId }, query },
  });
  if (error || !data) return apiFailure(error, 'Could not load similar submissions');
  return { success: true, data, error: null };
});

/** Flags on one student's work on a step. */
export const getSolutionSimilarity = prefetchable(async (solutionId: number): Promise<ApiResponse<SolutionSimilarityDto>> => {
  const { data, error } = await client.GET('/api/similarity/solutions/{solutionId}', {
    params: { path: { solutionId } },
  });
  if (error || !data) return apiFailure(error, 'Could not load similarity flags');
  return { success: true, data, error: null };
});

export async function compareSubmissions(
  submissionAId: number,
  submissionBId: number
): Promise<ApiResponse<SimilarityComparisonDto>> {
  const { data, error } = await client.GET('/api/similarity/compare', {
    params: { query: { submissionAId, submissionBId } },
  });
  if (error || !data) return apiFailure(error, 'Could not compare these submissions');
  return { success: true, data, error: null };
}

export async function compareSubmissionFiles(query: {
  submissionAId: number;
  submissionBId: number;
  fileA: string;
  fileB: string;
}): Promise<ApiResponse<SimilarityFileComparisonDto>> {
  const { data, error } = await client.GET('/api/similarity/compare/file', { params: { query } });
  if (error || !data) return apiFailure(error, 'Could not load this file');
  return { success: true, data, error: null };
}

/** Everyone in the course with work on the step. */
export async function listSimilarityStudents(stepId: number): Promise<ApiResponse<SimilarityStudentDto[]>> {
  const { data, error } = await client.GET('/api/similarity/steps/{stepId}/students', {
    params: { path: { stepId } },
  });
  if (error || !data) return apiFailure(error, 'Could not load students');
  return { success: true, data, error: null };
}

export async function flagSimilarity(
  stepId: number,
  body: components['schemas']['CreateSimilarityFlagDto']
): Promise<ApiResponse<true>> {
  const { error } = await client.POST('/api/similarity/steps/{stepId}/flags', {
    params: { path: { stepId } },
    body,
  });
  if (error) return apiFailure(error, 'Could not add flag');
  return { success: true, data: true, error: null };
}

/** Takes back a flag staff added. */
export async function removeSimilarityFlag(flagId: number): Promise<ApiResponse<true>> {
  const { error } = await client.DELETE('/api/similarity/flags/{flagId}', {
    params: { path: { flagId } },
  });
  if (error) return apiFailure(error, 'Could not remove flag');
  return { success: true, data: true, error: null };
}

export async function setSimilarityFlagStatus(
  flagId: number,
  status: SimilarityFlagStatus
): Promise<ApiResponse<true>> {
  const { error } = await client.PATCH('/api/similarity/flags/{flagId}/status', {
    params: { path: { flagId } },
    body: { status },
  });
  if (error) return apiFailure(error, 'Could not update flag');
  return { success: true, data: true, error: null };
}

/** Reviews a whole group, or with `solutionId` only that student's matches in it. */
export async function setSimilarityGroupStatus(
  stepId: number,
  groupKey: number,
  body: components['schemas']['UpdateSimilarityGroupStatusDto']
): Promise<ApiResponse<true>> {
  const { error } = await client.PATCH('/api/similarity/steps/{stepId}/groups/{groupKey}/status', {
    params: { path: { stepId, groupKey } },
    body,
  });
  if (error) return apiFailure(error, 'Could not update flag');
  return { success: true, data: true, error: null };
}

/** Compares a step's submissions now instead of after the next one comes in. */
export async function requestSimilarityScan(stepId: number): Promise<ApiResponse<true>> {
  const { error } = await client.POST('/api/similarity/steps/{stepId}/scan', {
    params: { path: { stepId } },
  });
  if (error) return apiFailure(error, 'Could not start similarity check');
  return { success: true, data: true, error: null };
}
