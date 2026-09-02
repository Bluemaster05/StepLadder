import { client } from './client-settings/client';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
type UserResponse = components['schemas']['UserResponseDto'];

export async function login(email: string, password: string): Promise<void> {
  const { error } = await client.POST('/api/auth/login', {
    body: { email, password },
  });
  if (error) throw new Error('Login failed');
}

export async function logout(): Promise<void> {
  const { error } = await client.POST('/api/auth/logout');
  if (error) throw new Error('Logout failed');
}

export async function getProfile(): Promise<UserResponse | null> {
  const { data, error } = await client.GET('/api/auth/profile');
  if (error || !data) return null;
  return data;
}

export async function register(email: string, password: string): Promise<void> {

}

