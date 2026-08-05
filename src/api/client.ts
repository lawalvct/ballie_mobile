import { AxiosError, create, isAxiosError } from 'axios';

import { env } from '@/config/env';
import { getCachedSession } from '@/storage/session-vault';

export const apiClient = create({
  baseURL: env.apiUrl,
  timeout: 30_000,
  headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use((config) => {
  const session = getCachedSession();
  if (session) config.headers.Authorization = `${session.tokenType} ${session.token}`;
  return config;
});

type ErrorBody = { message?: string; errors?: Record<string, string[]> };

export function getApiErrorMessage(error: unknown): string {
  if (!isAxiosError<ErrorBody>(error)) {
    return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
  }
  const axiosError = error as AxiosError<ErrorBody>;
  if (!axiosError.response) return 'You appear to be offline. Check your connection and try again.';
  const body = axiosError.response.data;
  const fieldMessage = body?.errors ? Object.values(body.errors).flat()[0] : undefined;
  return fieldMessage ?? body?.message ?? 'The request could not be completed.';
}

export const tenantApiPath = (tenantSlug: string, path: string) =>
  `/tenant/${encodeURIComponent(tenantSlug)}/${path.replace(/^\/+/, '')}`;
