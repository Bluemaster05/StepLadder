import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { getApiErrorMessage } from './errorMessage';

type GraderImageBuildSummaryDto = components['schemas']['GraderImageBuildSummaryDto'];
type GraderImageBuildDto = components['schemas']['GraderImageBuildDto'];
type GraderConfigBuildsDto = components['schemas']['GraderConfigBuildsDto'];
type GraderConfigStepBuildDto = components['schemas']['GraderConfigStepBuildDto'];
type StepGraderBuildDto = components['schemas']['StepGraderBuildDto'];
type GraderImageBuildStatus = components['schemas']['GraderImageBuildStatusEnum'];
type GraderImageKind = components['schemas']['GraderImageKindEnum'];

export type {
  GraderImageBuildSummaryDto,
  GraderImageBuildDto,
  GraderConfigBuildsDto,
  GraderConfigStepBuildDto,
  StepGraderBuildDto,
  GraderImageBuildStatus,
  GraderImageKind,
};

function failure<T>(
  body: { message?: unknown; statusCode?: number } | undefined,
  fallback: string
): ApiResponse<T> {
  return {
    success: false,
    data: null,
    error: { message: getApiErrorMessage(body, fallback), code: body?.statusCode?.toString() ?? '0' },
  };
}

/** A config's setup image and each using step's image. */
export async function getGraderConfigBuilds(id: number): Promise<ApiResponse<GraderConfigBuildsDto>> {
  const { data, error } = await client.GET('/api/grader-configs/{id}/builds', {
    params: { path: { id } },
  });
  if (error || !data) return failure(error, 'Failed to load the grader images');
  return { success: true, data, error: null };
}

/** Build the config's images again from scratch. */
export async function rebuildGraderConfig(id: number): Promise<ApiResponse<GraderConfigBuildsDto>> {
  const { data, error } = await client.POST('/api/grader-configs/{id}/rebuild', {
    params: { path: { id } },
  });
  if (error || !data) return failure(error, 'Failed to start the rebuild');
  return { success: true, data, error: null };
}

export async function getGraderImageBuild(id: number): Promise<ApiResponse<GraderImageBuildDto>> {
  const { data, error } = await client.GET('/api/grader-image-builds/{id}', {
    params: { path: { id } },
  });
  if (error || !data) return failure(error, 'Failed to load the image build');
  return { success: true, data, error: null };
}

/** The image an autograded step's runs use, for the step editor. */
export async function getStepGraderBuild(stepId: number): Promise<ApiResponse<StepGraderBuildDto>> {
  const { data, error } = await client.GET('/api/grader-image-builds/steps/{stepId}', {
    params: { path: { stepId } },
  });
  if (error || !data) return failure(error, "Failed to load the step's grader image");
  return { success: true, data, error: null };
}

/** Builds still in progress, so pages know to check again. */
export function isBuildUnfinished(build: { status: GraderImageBuildStatus } | null | undefined): boolean {
  return build?.status === 'QUEUED' || build?.status === 'BUILDING';
}
