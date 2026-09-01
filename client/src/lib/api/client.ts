import createClient from 'openapi-fetch';
import type { paths } from './schema';

export const client = createClient<paths>({
  baseUrl: 'http://localhost:4000',
  credentials: 'include',
});
