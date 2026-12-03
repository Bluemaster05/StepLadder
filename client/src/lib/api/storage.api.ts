import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { getApiErrorMessage } from './errorMessage';

type StorageOverviewDto = components['schemas']['StorageOverviewDto'];
type StorageUserDto = components['schemas']['StorageUserDto'];
type StorageImageDto = components['schemas']['StorageImageDto'];
type StorageOwnerDto = components['schemas']['StorageOwnerDto'];
type StorageLabDto = components['schemas']['StorageLabDto'];
type StorageCourseDto = components['schemas']['StorageCourseDto'];
type StorageAssignmentDto = components['schemas']['StorageAssignmentDto'];
type StorageCategoryDto = components['schemas']['StorageCategoryDto'];
type DockerUsageDto = components['schemas']['DockerUsageDto'];
type FilesUsageDto = components['schemas']['FilesUsageDto'];
type DatabaseUsageDto = components['schemas']['DatabaseUsageDto'];
type DiskSpaceDto = components['schemas']['DiskSpaceDto'];
type OwnedUsageDto = components['schemas']['OwnedUsageDto'];
type OwnUsageDto = components['schemas']['OwnUsageDto'];
type ImageUsageDto = components['schemas']['ImageUsageDto'];
type StorageImageKind = components['schemas']['StorageImageKindEnum'];

export type {
  StorageOverviewDto,
  StorageUserDto,
  StorageImageDto,
  StorageOwnerDto,
  StorageLabDto,
  StorageCourseDto,
  StorageAssignmentDto,
  StorageCategoryDto,
  DockerUsageDto,
  FilesUsageDto,
  DatabaseUsageDto,
  DiskSpaceDto,
  OwnedUsageDto,
  OwnUsageDto,
  ImageUsageDto,
  StorageImageKind,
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

export async function getStorageOverview(): Promise<ApiResponse<StorageOverviewDto>> {
  const { data, error } = await client.GET('/api/admin/storage');
  if (error || !data) return failure(error, 'Failed to load storage');
  return { success: true, data, error: null };
}

export async function getUserStorage(userId: number): Promise<ApiResponse<StorageUserDto>> {
  const { data, error } = await client.GET('/api/admin/storage/users/{userId}', {
    params: { path: { userId } },
  });
  if (error || !data) return failure(error, "Failed to load this person's storage");
  return { success: true, data, error: null };
}

export async function getMyStorage(): Promise<ApiResponse<StorageUserDto>> {
  const { data, error } = await client.GET('/api/storage/me');
  if (error || !data) return failure(error, 'Failed to load your storage');
  return { success: true, data, error: null };
}

export async function refreshStorage(): Promise<ApiResponse<null>> {
  const { error, response } = await client.POST('/api/admin/storage/refresh');
  if (error || !response.ok) return failure(error, 'Failed to start measuring');
  return { success: true, data: null, error: null };
}

export async function removeStorageImage(imageId: string): Promise<ApiResponse<null>> {
  const { error, response } = await client.POST('/api/admin/storage/images/remove', {
    body: { imageId },
  });
  if (error || !response.ok) return failure(error, 'Failed to remove the image');
  return { success: true, data: null, error: null };
}

export async function pruneDanglingImages(): Promise<ApiResponse<null>> {
  const { error, response } = await client.POST('/api/admin/storage/images/prune-dangling');
  if (error || !response.ok) return failure(error, 'Failed to start the cleanup');
  return { success: true, data: null, error: null };
}

export async function pruneLabRuns(labId: number): Promise<ApiResponse<{ deletedRuns: number }>> {
  const { data, error } = await client.POST('/api/storage/labs/{labId}/prune-runs', {
    params: { path: { labId } },
  });
  if (error || !data) return failure(error, "Failed to delete the lab's old runs");
  return { success: true, data, error: null };
}
