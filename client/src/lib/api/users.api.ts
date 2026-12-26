import { client } from './client-settings/client';
import type { components, operations } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';
import { prefetchable } from './sharedRequest';

type UserResponseDto = components['schemas']['UserResponseDto'];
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

export const getUserById = prefetchable(async (id: number): Promise<ApiResponse<UserResponseDto>> => {
  const { data, error } = await client.GET('/api/users/{id}', {
    params: { path: { id } },
  });
  if (error || !data) return apiFailure(error, 'Could not load user');
  return { success: true, data, error: null };
});

/**
 * Platform admins only. Every role set the user could have, with the reason the server would
 * refuse each change right now (null when it wouldn't).
 */
export const getUserRoleOptions = prefetchable(async (id: number): Promise<ApiResponse<RoleOptionDto[]>> => {
  const { data, error } = await client.GET('/api/users/{id}/role-options', {
    params: { path: { id } },
  });
  if (error || !data) return apiFailure(error, 'Could not load role options');
  return { success: true, data, error: null };
});

export async function deleteUser(id: number): Promise<ApiResponse<void>> {
  const { error } = await client.DELETE('/api/users/{id}', {
    params: { path: { id } },
  });
  if (error) return apiFailure(error, 'Could not delete user');
  return {
    success: true,
    data: void 0,
    error: null,
  };
}

/** One page of users in email order, with counts per role. Platform admins only. */
export const searchUsers = prefetchable(async (query: UsersQuery): Promise<ApiResponse<UserListResponseDto>> => {
  const { data, error } = await client.GET('/api/users/search', { params: { query } });
  if (error || !data) return apiFailure(error, 'Could not load users');
  return { success: true, data, error: null };
});

/** Platform admins only. */
export async function createUser(body: CreateUserDto): Promise<ApiResponse<UserResponseDto>> {
  const { data, error } = await client.POST('/api/users', { body });
  if (error || !data) return apiFailure(error, 'Could not create user');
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
  if (error || !data) return apiFailure(error, 'Could not update user roles');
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
  if (error || !data) return apiFailure(error, 'Could not update user name');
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
  if (error || !data) return apiFailure(error, 'Could not update user email');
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
  if (error || !data) return apiFailure(error, 'Could not update user password');
  return { success: true, data, error: null };
}
