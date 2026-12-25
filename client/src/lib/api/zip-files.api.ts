import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import type { StepResponseDto } from './steps.api';
import { apiFailure } from './apiFailure';

export type ZipTreeDto = components['schemas']['ZipTreeDto'];
export type ZipFileDto = components['schemas']['ZipFileDto'];
export type GraderFilesDto = components['schemas']['GraderFilesDto'];

const LIST_FAILED = 'Could not load files';
const FILE_FAILED = 'Could not load file';
const SAVE_FAILED = 'Could not save file';

export async function getSubmissionZip(id: number): Promise<ApiResponse<ZipTreeDto>> {
  const { data, error } = await client.GET('/api/submissions/{id}/zip', { params: { path: { id } } });
  if (error || !data) return apiFailure(error, LIST_FAILED);
  return { success: true, data, error: null };
}

export async function getSubmissionZipFile(id: number, path: string): Promise<ApiResponse<ZipFileDto>> {
  const { data, error } = await client.GET('/api/submissions/{id}/zip/file', {
    params: { path: { id }, query: { path } },
  });
  if (error || !data) return apiFailure(error, FILE_FAILED);
  return { success: true, data, error: null };
}

export async function getGraderFiles(stepId: number): Promise<ApiResponse<GraderFilesDto>> {
  const { data, error } = await client.GET('/api/steps/{id}/grader/files', { params: { path: { id: stepId } } });
  if (error || !data) return apiFailure(error, LIST_FAILED);
  return { success: true, data, error: null };
}

export async function getGraderFile(stepId: number, path: string): Promise<ApiResponse<ZipFileDto>> {
  const { data, error } = await client.GET('/api/steps/{id}/grader/file', {
    params: { path: { id: stepId }, query: { path } },
  });
  if (error || !data) return apiFailure(error, FILE_FAILED);
  return { success: true, data, error: null };
}

/** `version` is the one the change was made to; the save is refused if the grader changed since. */
export async function updateGraderFile(
  stepId: number,
  change: { path: string; version: string; content: string }
): Promise<ApiResponse<StepResponseDto>> {
  const formData = new FormData();
  formData.append('path', change.path);
  formData.append('version', change.version);
  // As a file, so the text arrives byte for byte: form fields have their line endings changed
  formData.append('file', new Blob([change.content]), 'content');
  const { data, error } = await client.PUT('/api/steps/{id}/grader/file', {
    params: { path: { id: stepId } },
    body: formData as unknown as components['schemas']['UpdateGraderFileDto'],
  });
  if (error || !data) return apiFailure(error, SAVE_FAILED);
  return { success: true, data, error: null };
}
