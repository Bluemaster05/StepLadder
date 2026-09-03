import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';

type UserResponseDto = components['schemas']['UserResponseDto'];
type UserListResponse = components['schemas']['UserResponseDto'][];

export async function getUsers(): Promise<ApiResponse<UserListResponse>> {
  const { data, error } = await client.GET('/api/users');
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: error?.error ?? 'Failed to fetch users',
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data,
    error: null,
  };
}

export async function getUsersInCourse(courseId: number): Promise<ApiResponse<UserListResponse>> {
  const { data, error } = await client.GET('/api/users/course/{courseId}', {
    params: { path: { courseId } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: error?.error ?? 'Failed to fetch users in course',
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data,
    error: null,
  };
}

export async function getUserById(id: number): Promise<ApiResponse<UserResponseDto | null>> {
  const { data, error } = await client.GET('/api/users/{id}', {
    params: { path: { id } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: error?.error ?? 'Failed to fetch user',
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data,
    error: null,
  };
}

export async function deleteUser(id: number): Promise<ApiResponse<void>> {
  const { error } = await client.DELETE('/api/users/{id}', {
    params: { path: { id } },
  });
  if (error) {
    return {
      success: false,
      data: null,
      error: {
        message: error.error ?? 'Failed to delete user',
        code: error.statusCode.toString(),
      },
    };
  }
  return {
    success: true,
    data: void 0,
    error: null,
  };
}
