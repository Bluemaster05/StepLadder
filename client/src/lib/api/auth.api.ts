import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { getApiErrorMessage } from './errorMessage';
import { apiFailure } from './apiFailure';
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
        message: getApiErrorMessage(error, 'Could not sign in'),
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
        message: getApiErrorMessage(error, 'Could not sign out'),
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
        message: getApiErrorMessage(error, 'Could not load your profile'),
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
        message: getApiErrorMessage(error, 'Could not update your name'),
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
        message: getApiErrorMessage(error, 'Could not create your account'),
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
        message: getApiErrorMessage(error, 'Could not refresh your session'),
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



type MessageResponse = components['schemas']['MessageResponseDto'];

/** Asks for a new link to verify the signed-in user's email. */
export async function resendVerificationEmail(): Promise<ApiResponse<MessageResponse>> {
  const { data, error } = await client.POST('/api/auth/verify-email/resend');
  if (error || !data) return apiFailure(error, 'Could not send verification link');
  return { success: true, data, error: null };
}

/** Verifies an email with the token from its link. */
export async function verifyEmail(token: string): Promise<ApiResponse<MessageResponse>> {
  const { data, error } = await client.POST('/api/auth/verify-email', { body: { token } });
  if (error || !data) return apiFailure(error, 'Could not verify your email');
  return { success: true, data, error: null };
}

/** Emails a password reset link, if an account has this email. */
export async function requestPasswordReset(email: string): Promise<ApiResponse<MessageResponse>> {
  const { data, error } = await client.POST('/api/auth/forgot-password', { body: { email } });
  if (error || !data) return apiFailure(error, 'Could not send password reset link');
  return { success: true, data, error: null };
}

/** Sets a new password with the token from a reset or welcome email. */
export async function resetPassword(
  token: string,
  password: string,
): Promise<ApiResponse<MessageResponse>> {
  const { data, error } = await client.POST('/api/auth/reset-password', {
    body: { token, password },
  });
  if (error || !data) return apiFailure(error, 'Could not set your password');
  return { success: true, data, error: null };
}

/** Starts changing the signed-in user's email; the new address gets a link to confirm. */
export async function requestEmailChange(
  newEmail: string,
  password: string,
): Promise<ApiResponse<MessageResponse>> {
  const { data, error } = await client.POST('/api/auth/email-change', {
    body: { newEmail, password },
  });
  if (error || !data) return apiFailure(error, 'Could not change your email');
  return { success: true, data, error: null };
}

/** Finishes an email change with the token from its link. */
export async function confirmEmailChange(token: string): Promise<ApiResponse<MessageResponse>> {
  const { data, error } = await client.POST('/api/auth/email-change/confirm', { body: { token } });
  if (error || !data) return apiFailure(error, 'Could not confirm your email change');
  return { success: true, data, error: null };
}
