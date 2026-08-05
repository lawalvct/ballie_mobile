const DEFAULT_API_URL = 'https://ballie.co/api/v1';

const normalizeUrl = (value: string) => value.replace(/\/+$/, '');

export const env = {
  apiUrl: normalizeUrl(process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL),
  isDevelopment: __DEV__,
} as const;
