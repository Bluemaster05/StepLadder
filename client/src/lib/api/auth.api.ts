import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { getApiErrorMessage } from './errorMessage';
type UserResponse = components['schemas']['UserResponseDto'];

export async function login(email: string, password: string): Promise<ApiResponse<void>> {
  const { error } = await client.POST('/api/auth/login', {
    body: { email, password },
  });
  if (error) {
    return {
      success: false,
      data: null,
      error: {
        message: error.error ?? 'Login failed',
        code: error.statusCode.toString()
      },
    };
  }
  return {
    success: true,
    data: void 0,
    error: null,
  };
}

export async function logout(): Promise<ApiResponse<void>> {
  const { error } = await client.POST('/api/auth/logout');
  if (error) {
    return {
      success: false,
      data: null,
      error: {
        message: error.error ?? 'Logout failed',
        code: error.statusCode.toString()
      },
    };
  }
  return {
    success: true,
    data: void 0,
    error: null,
  };
}

export async function getProfile(): Promise<ApiResponse<UserResponse | null>> {
  const { data, error } = await client.GET('/api/auth/profile');
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: error?.error ?? 'Failed to fetch profile',
        code: error?.statusCode.toString() ?? '0'
      },
    };
  }
  return {
    success: true,
    data,
    error: null,
  };
}

/** Changes the signed-in user's own name. */
export async function updateProfile(
  body: components['schemas']['UserNameDto'],
): Promise<ApiResponse<UserResponse>> {
  const { data, error } = await client.PATCH('/api/auth/profile', { body });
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

export async function register(
  body: components['schemas']['RegisterDto'],
): Promise<ApiResponse<void>> {
  const { error } = await client.POST('/api/auth/register', { body });
  if (error) {
    return {
      success: false,
      data: null,
      error: {
        message: error.error ?? 'Registration failed',
        code: error.statusCode.toString()
      },
    };
  }
  return {
    success: true,
    data: void 0,
    error: null,
  };
}

export async function refreshToken(): Promise<ApiResponse<void>> {
  const { error } = await client.POST('/api/auth/refresh');
  if (error) {
    return {
      success: false,
      data: null,
      error: {
        message: error.error ?? 'Token refresh failed',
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


