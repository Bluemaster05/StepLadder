import { apiUrl, client } from './client-settings/client';
import type { components, operations } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';
import { prefetchable } from './sharedRequest';

type LabSummaryDto = components['schemas']['LabSummaryDto'];
type LabDto = components['schemas']['LabDto'];
type LabSampleDto = components['schemas']['LabSampleDto'];
type LabSettingsResponseDto = components['schemas']['LabSettingsResponseDto'];
type LabRunSummaryDto = components['schemas']['LabRunSummaryDto'];
type LabRunDetailDto = components['schemas']['LabRunDetailDto'];
type UpdateLabDto = components['schemas']['UpdateLabDto'];
type UpdateLabSampleDto = components['schemas']['UpdateLabSampleDto'];
type SavedLabConfigDto = components['schemas']['SavedLabConfigDto'];
type LabStepTargetsDto = components['schemas']['LabStepTargetsDto'];
type LabStepConfigOptionDto = components['schemas']['LabStepConfigOptionDto'];
type LabStepCourseOptionDto = components['schemas']['LabStepCourseOptionDto'];
type LabStepAssignmentOptionDto = components['schemas']['LabStepAssignmentOptionDto'];
type LabStepOptionDto = components['schemas']['LabStepOptionDto'];
type SaveLabToStepDto = components['schemas']['SaveLabToStepDto'];
type SavedLabToStepDto = components['schemas']['SavedLabToStepDto'];
type LabSampleKind = components['schemas']['LabSampleKindEnum'];
type LabCheckpointDto = components['schemas']['LabCheckpointDto'];
type CheckpointTreeDto = components['schemas']['CheckpointTreeDto'];
type CheckpointEntryDto = components['schemas']['CheckpointEntryDto'];
type CheckpointFileDto = components['schemas']['CheckpointFileDto'];
type CheckpointDiffDto = components['schemas']['CheckpointDiffDto'];
type CheckpointChangeDto = components['schemas']['CheckpointChangeDto'];
type CheckpointFileDiffDto = components['schemas']['CheckpointFileDiffDto'];
type CheckpointName = LabCheckpointDto['name'];
type GraderUploadBody = NonNullable<
  operations['LabsController_uploadGrader']['requestBody']
>['content']['multipart/form-data'];
type SampleUploadBody = NonNullable<
  operations['LabsController_addSample']['requestBody']
>['content']['multipart/form-data'];
type SampleFileUploadBody = NonNullable<
  operations['LabsController_replaceSampleFile']['requestBody']
>['content']['multipart/form-data'];

export type {
  LabSummaryDto,
  LabDto,
  LabSampleDto,
  LabSettingsResponseDto,
  LabRunSummaryDto,
  LabRunDetailDto,
  UpdateLabDto,
  UpdateLabSampleDto,
  SavedLabConfigDto,
  LabStepTargetsDto,
  LabStepConfigOptionDto,
  LabStepCourseOptionDto,
  LabStepAssignmentOptionDto,
  LabStepOptionDto,
  SaveLabToStepDto,
  SavedLabToStepDto,
  LabSampleKind,
  LabCheckpointDto,
  CheckpointTreeDto,
  CheckpointEntryDto,
  CheckpointFileDto,
  CheckpointDiffDto,
  CheckpointChangeDto,
  CheckpointFileDiffDto,
  CheckpointName,
};

/** The teacher's labs, most recently opened first. */
export const listLabs = prefetchable(async (): Promise<ApiResponse<LabSummaryDto[]>> => {
  const { data, error } = await client.GET('/api/labs');
  if (error || !data) return apiFailure(error, 'Could not load labs');
  return { success: true, data, error: null };
});

export const getLab = prefetchable(async (id: number): Promise<ApiResponse<LabDto>> => {
  const { data, error } = await client.GET('/api/labs/{id}', { params: { path: { id } } });
  if (error || !data) return apiFailure(error, 'Could not load lab');
  return { success: true, data, error: null };
});

/** Notes that the teacher opened the lab, which puts it first in their lab list. */
export async function recordLabVisit(id: number): Promise<ApiResponse<void>> {
  const { error } = await client.POST('/api/labs/{id}/visit', { params: { path: { id } } });
  if (error) return apiFailure(error, 'Could not record lab visit');
  return { success: true, data: undefined, error: null };
}

export async function createLab(name: string, fromConfigId?: number): Promise<ApiResponse<LabDto>> {
  const { data, error } = await client.POST('/api/labs', {
    body: fromConfigId === undefined ? { name } : { name, fromConfigId },
  });
  if (error || !data) return apiFailure(error, 'Could not create lab');
  return { success: true, data, error: null };
}

export async function updateLab(id: number, body: UpdateLabDto): Promise<ApiResponse<LabDto>> {
  const { data, error } = await client.PATCH('/api/labs/{id}', { params: { path: { id } }, body });
  if (error || !data) return apiFailure(error, 'Could not save lab');
  return { success: true, data, error: null };
}

export async function deleteLab(id: number): Promise<ApiResponse<void>> {
  const { error } = await client.DELETE('/api/labs/{id}', { params: { path: { id } } });
  if (error) return apiFailure(error, 'Could not delete lab');
  return { success: true, data: undefined, error: null };
}

export async function uploadLabGrader(id: number, file: File): Promise<ApiResponse<LabDto>> {
  const formData = new FormData();
  formData.append('file', file);
  const { data, error } = await client.PUT('/api/labs/{id}/grader', {
    params: { path: { id } },
    // openapi-fetch sends FormData as is; the schema types the binary field as a string
    body: formData as unknown as GraderUploadBody,
  });
  if (error || !data) return apiFailure(error, `Could not upload ${file.name}`);
  return { success: true, data, error: null };
}

export function labGraderUrl(id: number): string {
  return apiUrl(`/api/labs/${id}/grader`);
}

export interface NewLabSample {
  name: string;
  kind: LabSampleKind;
  file: File | null;
  textContent: string;
  expectedScore: number | null;
}

export async function addLabSample(id: number, sample: NewLabSample): Promise<ApiResponse<LabSampleDto>> {
  const formData = new FormData();
  formData.append('name', sample.name);
  formData.append('kind', sample.kind);
  if (sample.kind === 'TEXT') formData.append('textContent', sample.textContent);
  if (sample.expectedScore !== null) formData.append('expectedScore', String(sample.expectedScore));
  if (sample.file && sample.kind !== 'TEXT') formData.append('file', sample.file);
  const { data, error } = await client.POST('/api/labs/{id}/samples', {
    params: { path: { id } },
    body: formData as unknown as SampleUploadBody,
  });
  if (error || !data) return apiFailure(error, 'Could not add sample');
  return { success: true, data, error: null };
}

export async function updateLabSample(
  id: number,
  sampleId: number,
  body: UpdateLabSampleDto
): Promise<ApiResponse<LabSampleDto>> {
  const { data, error } = await client.PATCH('/api/labs/{id}/samples/{sampleId}', {
    params: { path: { id, sampleId } },
    body,
  });
  if (error || !data) return apiFailure(error, 'Could not save sample');
  return { success: true, data, error: null };
}

/** Downloads the sample: its zip or file as uploaded, or a text sample's answer as .txt. */
export function labSampleFileUrl(id: number, sampleId: number): string {
  return apiUrl(`/api/labs/${id}/samples/${sampleId}/file`);
}

/** Swaps a zip or file sample's upload for a new one; its name, expected score and runs stay. */
export async function replaceLabSampleFile(
  id: number,
  sampleId: number,
  file: File
): Promise<ApiResponse<LabSampleDto>> {
  const formData = new FormData();
  formData.append('file', file);
  const { data, error } = await client.PUT('/api/labs/{id}/samples/{sampleId}/file', {
    params: { path: { id, sampleId } },
    body: formData as unknown as SampleFileUploadBody,
  });
  if (error || !data) return apiFailure(error, `Could not upload ${file.name}`);
  return { success: true, data, error: null };
}

export async function deleteLabSample(id: number, sampleId: number): Promise<ApiResponse<void>> {
  const { error } = await client.DELETE('/api/labs/{id}/samples/{sampleId}', {
    params: { path: { id, sampleId } },
  });
  if (error) return apiFailure(error, 'Could not delete sample');
  return { success: true, data: undefined, error: null };
}

/** Runs the lab on the given samples, or on all of them. */
export async function runLab(
  id: number,
  sampleIds: number[] | undefined,
  isolated: boolean
): Promise<ApiResponse<LabRunSummaryDto[]>> {
  const { data, error } = await client.POST('/api/labs/{id}/runs', {
    params: { path: { id } },
    body: sampleIds ? { sampleIds, isolated } : { isolated },
  });
  if (error || !data) return apiFailure(error, 'Could not start lab run');
  return { success: true, data: data.items, error: null };
}

/** Starts the grader check on a sample that expects full marks. */
export async function checkLabGrader(id: number, sampleId: number): Promise<ApiResponse<LabRunSummaryDto[]>> {
  const { data, error } = await client.POST('/api/labs/{id}/check', {
    params: { path: { id } },
    body: { sampleId },
  });
  if (error || !data) return apiFailure(error, 'Could not start the grader check');
  return { success: true, data: data.items, error: null };
}

/** The teacher's word that the grader never runs the shared files the check couldn't test. */
export async function confirmLabCheck(id: number): Promise<ApiResponse<LabDto>> {
  const { data, error } = await client.POST('/api/labs/{id}/check/confirmation', { params: { path: { id } } });
  if (error || !data) return apiFailure(error, 'Could not save the confirmation');
  return { success: true, data, error: null };
}

export async function listLabRuns(id: number, sampleId?: number): Promise<ApiResponse<LabRunSummaryDto[]>> {
  const { data, error } = await client.GET('/api/labs/{id}/runs', {
    params: { path: { id }, query: sampleId === undefined ? {} : { sampleId } },
  });
  if (error || !data) return apiFailure(error, 'Could not load lab runs');
  return { success: true, data: data.items, error: null };
}

export async function getLabRun(id: number, runId: number): Promise<ApiResponse<LabRunDetailDto>> {
  const { data, error } = await client.GET('/api/labs/{id}/runs/{runId}', {
    params: { path: { id, runId } },
  });
  if (error || !data) return apiFailure(error, 'Could not load lab run');
  return { success: true, data, error: null };
}

export async function saveLabAsConfig(
  id: number,
  body: { mode: 'new'; name: string } | { mode: 'update' }
): Promise<ApiResponse<SavedLabConfigDto>> {
  const { data, error } = await client.POST('/api/labs/{id}/save-config', {
    params: { path: { id } },
    body,
  });
  if (error || !data) return apiFailure(error, 'Could not save grader config');
  return { success: true, data, error: null };
}

/** The assignments of a course you teach, for saving a lab to one of their steps. */
export async function getLabTargetAssignments(courseId: number): Promise<ApiResponse<LabStepAssignmentOptionDto[]>> {
  const { data, error } = await client.GET('/api/labs/step-targets/courses/{courseId}', {
    params: { path: { courseId } },
  });
  if (error || !data) return apiFailure(error, 'Could not load course assignments');
  return { success: true, data, error: null };
}

/** The steps of an assignment a lab can be saved to. */
export async function getLabTargetSteps(assignmentId: number): Promise<ApiResponse<LabStepOptionDto[]>> {
  const { data, error } = await client.GET('/api/labs/step-targets/assignments/{assignmentId}', {
    params: { path: { assignmentId } },
  });
  if (error || !data) return apiFailure(error, 'Could not load assignment steps');
  return { success: true, data, error: null };
}

/** The configs and the courses you teach that a lab can be saved to. */
export async function getLabStepTargets(id: number): Promise<ApiResponse<LabStepTargetsDto>> {
  const { data, error } = await client.GET('/api/labs/{id}/step-targets', { params: { path: { id } } });
  if (error || !data) return apiFailure(error, 'Could not load steps and configs');
  return { success: true, data, error: null };
}

/** Put the lab's grader, build command and settings on an existing step or a new draft step. */
export async function saveLabToStep(id: number, body: SaveLabToStepDto): Promise<ApiResponse<SavedLabToStepDto>> {
  const { data, error } = await client.POST('/api/labs/{id}/save-to-step', {
    params: { path: { id } },
    body,
  });
  if (error || !data) return apiFailure(error, 'Could not save lab to step');
  return { success: true, data, error: null };
}

export async function getCheckpointTree(
  id: number,
  runId: number,
  name: CheckpointName
): Promise<ApiResponse<CheckpointTreeDto>> {
  const { data, error } = await client.GET('/api/labs/{id}/runs/{runId}/checkpoints/{name}/tree', {
    params: { path: { id, runId, name } },
  });
  if (error || !data) return apiFailure(error, 'Could not load checkpoint files');
  return { success: true, data, error: null };
}

export async function getCheckpointFile(
  id: number,
  runId: number,
  name: CheckpointName,
  path: string
): Promise<ApiResponse<CheckpointFileDto>> {
  const { data, error } = await client.GET('/api/labs/{id}/runs/{runId}/checkpoints/{name}/file', {
    params: { path: { id, runId, name }, query: { path } },
  });
  if (error || !data) return apiFailure(error, 'Could not load checkpoint file');
  return { success: true, data, error: null };
}

export async function getCheckpointDiff(id: number, runId: number): Promise<ApiResponse<CheckpointDiffDto>> {
  const { data, error } = await client.GET('/api/labs/{id}/runs/{runId}/checkpoint-diff', {
    params: { path: { id, runId } },
  });
  if (error || !data) return apiFailure(error, 'Could not compare checkpoints');
  return { success: true, data, error: null };
}

export async function getCheckpointFileDiff(
  id: number,
  runId: number,
  path: string
): Promise<ApiResponse<CheckpointFileDiffDto>> {
  const { data, error } = await client.GET('/api/labs/{id}/runs/{runId}/checkpoint-diff/file', {
    params: { path: { id, runId }, query: { path } },
  });
  if (error || !data) return apiFailure(error, 'Could not compare file');
  return { success: true, data, error: null };
}

export function checkpointDownloadUrl(id: number, runId: number, name: CheckpointName): string {
  return apiUrl(`/api/labs/${id}/runs/${runId}/checkpoints/${name}/download`);
}

/** One piece of a run's live output (see the server's LiveEntry). */
export type LiveOutputEntry =
  | { type: 'output'; stream: 'stdout' | 'stderr'; text: string }
  | { type: 'truncated'; stream: 'stdout' | 'stderr' }
  | { type: 'done' };

function isLiveOutputEntry(value: unknown): value is LiveOutputEntry {
  if (typeof value !== 'object' || value === null || !('type' in value)) return false;
  if (value.type === 'done') return true;
  if (!('stream' in value) || (value.stream !== 'stdout' && value.stream !== 'stderr')) return false;
  if (value.type === 'truncated') return true;
  return value.type === 'output' && 'text' in value && typeof value.text === 'string';
}

/**
 * Follow a run's output while it runs. The server replays everything so far each time the
 * stream (re)connects, so onRestart says to clear what was shown. Returns a function that
 * stops listening.
 */
export function followLabRunOutput(
  labId: number,
  runId: number,
  handlers: { onRestart: () => void; onEntry: (entry: LiveOutputEntry) => void }
): () => void {
  const source = new EventSource(apiUrl(`/api/labs/${labId}/runs/${runId}/output/stream`), {
    withCredentials: true,
  });
  source.addEventListener('open', handlers.onRestart);
  source.addEventListener('message', (event: MessageEvent<string>) => {
    let entry: unknown;
    try {
      entry = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!isLiveOutputEntry(entry)) return;
    handlers.onEntry(entry);
    // Done: stop, or EventSource would reconnect and replay it all
    if (entry.type === 'done') source.close();
  });
  return () => source.close();
}
