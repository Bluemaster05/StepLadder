import { client } from './client-settings/client';
import type { components, operations } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { getApiErrorMessage } from './errorMessage';

type UserResponseDto = components['schemas']['UserResponseDto'];
type UserListResponse = components['schemas']['UserResponseDto'][];
type CreateUserDto = components['schemas']['CreateUserDto'];
type Role = components['schemas']['Role'];
type UserListResponseDto = components['schemas']['UserListResponseDto'];
type UserNameDto = components['schemas']['UserNameDto'];
type UserRoleCountsDto = components['schemas']['UserRoleCountsDto'];
type RoleOptionDto = components['schemas']['RoleOptionDto'];
type UsersQuery = NonNullable<operations['UsersController_search']['parameters']['query']>;

export type {
  UserResponseDto,
  CreateUserDto,
  Role,
  UserListResponseDto,
  UserRoleCountsDto,
  UsersQuery,
  RoleOptionDto,
};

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

export async function getUserById(id: number): Promise<ApiResponse<UserResponseDto>> {
  const { data, error } = await client.GET('/api/users/{id}', {
    params: { path: { id } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to load user'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return { success: true, data, error: null };
}

/**
 * Platform admins only. Every role set the user could have, with the reason the server would
 * refuse each change right now (null when it wouldn't).
 */
export async function getUserRoleOptions(id: number): Promise<ApiResponse<RoleOptionDto[]>> {
  const { data, error } = await client.GET('/api/users/{id}/role-options', {
    params: { path: { id } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to load role options'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return { success: true, data, error: null };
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
        message: getApiErrorMessage(error, 'Failed to delete user'),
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

/** One page of users in email order, with counts per role. Platform admins only. */
export async function searchUsers(query: UsersQuery): Promise<ApiResponse<UserListResponseDto>> {
  const { data, error } = await client.GET('/api/users/search', { params: { query } });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to load users'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return { success: true, data, error: null };
}

/** Platform admins only. */
export async function createUser(body: CreateUserDto): Promise<ApiResponse<UserResponseDto>> {
  const { data, error } = await client.POST('/api/users', { body });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to create user'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return { success: true, data, error: null };
}

/** Platform admins only. */
export async function updateUserRoles(
  id: number,
  roles: Role[]
): Promise<ApiResponse<UserResponseDto>> {
  const { data, error } = await client.PATCH('/api/users/{id}/roles', {
    params: { path: { id } },
    body: { roles },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to change roles'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return { success: true, data, error: null };
}

/** Platform admins only. */
export async function updateUserName(
  id: number,
  body: UserNameDto
): Promise<ApiResponse<UserResponseDto>> {
  const { data, error } = await client.PATCH('/api/users/{id}/name', {
    params: { path: { id } },
    body,
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to change name'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return { success: true, data, error: null };
}

/** Platform admins only. */
export async function updateUserEmail(
  id: number,
  email: string
): Promise<ApiResponse<UserResponseDto>> {
  const { data, error } = await client.PATCH('/api/users/{id}/email', {
    params: { path: { id } },
    body: { email },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to change email'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return { success: true, data, error: null };
}

/** Platform admins only. Signs the user out of their other sessions. */
export async function updateUserPassword(
  id: number,
  password: string
): Promise<ApiResponse<UserResponseDto>> {
  const { data, error } = await client.PATCH('/api/users/{id}/password', {
    params: { path: { id } },
    body: { password },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to change password'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return { success: true, data, error: null };
}
