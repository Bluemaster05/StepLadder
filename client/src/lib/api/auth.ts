import { client } from './client';
import type { components } from './schema';

type UserResponse = components['schemas']['UserResponseDto'];

export async function getCsrfToken(): Promise<string> {
  const { data, error } = await client.GET('/api/auth/csrf-token');
  if (error || !data) throw new Error('Failed to get CSRF token');
  return data.token;
}

export async function login(email: string, password: string): Promise<void> {
  const token = await getCsrfToken();
  const { error } = await client.POST('/api/auth/login', {
    body: { email, password },
    headers: { 'X-CSRF-Token': token },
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

