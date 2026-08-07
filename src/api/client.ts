import { AxiosError, create, isAxiosError } from 'axios';

import { env } from '@/config/env';
import { notifyUnauthorized } from '@/api/session-events';
import { logApiError, logApiRequest, logApiResponse } from '@/api/dev-network-logger';
import { getCachedSession } from '@/storage/session-vault';

export const apiClient = create({
  // React Native DevTools records XMLHttpRequest traffic. Selecting the XHR
  // adapter explicitly keeps Axios calls visible in its Network panel.
  adapter: 'xhr',
  baseURL: env.apiUrl,
  timeout: 30_000,
  headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use((config) => {
  const session = getCachedSession();
  if (session) config.headers.Authorization = `${session.tokenType} ${session.token}`;
  logApiRequest(config);
  return config;
});

type ErrorBody = { message?: string; code?: string; errors?: Record<string, string[]> };

apiClient.interceptors.response.use(
  (response) => {
    logApiResponse(response);
    return response;
  },
  (error: unknown) => {
    logApiError(error);
    if (isAxiosError(error) && error.response?.status === 401) notifyUnauthorized();
    return Promise.reject(error);
  },
);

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

export function getApiErrorCode(error: unknown): string | null {
  return isAxiosError<ErrorBody>(error) ? error.response?.data?.code ?? null : null;
}

export const tenantApiPath = (tenantSlug: string, path: string) =>
  `/tenant/${encodeURIComponent(tenantSlug)}/${path.replace(/^\/+/, '')}`;
