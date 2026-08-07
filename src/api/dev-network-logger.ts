import { isAxiosError, type AxiosRequestConfig, type AxiosResponse } from 'axios';

const secretKeys = /^(authorization|cookie|password|password_confirmation|pin|push_token|token|access_token|refresh_token)$/i;

export function sanitizeForNetworkLog(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (typeof FormData !== 'undefined' && value instanceof FormData) return '[FormData]';
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) return value.map((item) => sanitizeForNetworkLog(item, seen));

  return Object.fromEntries(Object.entries(value).map(([key, item]) => [
    key,
    secretKeys.test(key) ? '[REDACTED]' : sanitizeForNetworkLog(item, seen),
  ]));
}

function requestUrl(config: AxiosRequestConfig): string {
  const base = config.baseURL?.replace(/\/$/, '') ?? '';
  const path = config.url?.startsWith('http') ? config.url : `${base}/${config.url?.replace(/^\//, '') ?? ''}`;
  return path;
}

export function logApiRequest(config: AxiosRequestConfig): void {
  if (!__DEV__) return;
  console.log(`[API →] ${(config.method ?? 'GET').toUpperCase()} ${requestUrl(config)}`, {
    params: sanitizeForNetworkLog(config.params),
    payload: sanitizeForNetworkLog(config.data),
    headers: sanitizeForNetworkLog(config.headers),
  });
}

export function logApiResponse(response: AxiosResponse): void {
  if (!__DEV__) return;
  console.log(`[API ←] ${response.status} ${(response.config.method ?? 'GET').toUpperCase()} ${requestUrl(response.config)}`, {
    response: sanitizeForNetworkLog(response.data),
  });
}

export function logApiError(error: unknown): void {
  if (!__DEV__) return;
  if (!isAxiosError(error)) {
    console.warn('[API ✕] Non-Axios error', error);
    return;
  }
  console.warn(`[API ✕] ${error.response?.status ?? 'NETWORK'} ${(error.config?.method ?? 'GET').toUpperCase()} ${requestUrl(error.config ?? {})}`, {
    message: error.message,
    response: sanitizeForNetworkLog(error.response?.data),
  });
}
