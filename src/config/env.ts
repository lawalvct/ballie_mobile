const normalizeUrl = (value: string) => value.replace(/\/+$/, '');
const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL;

if (!configuredApiUrl) {
  throw new Error('EXPO_PUBLIC_API_URL is required. Configure a development, staging, or production API explicitly.');
}

export const env = {
  apiUrl: normalizeUrl(configuredApiUrl),
  appEnv: process.env.EXPO_PUBLIC_APP_ENV ?? (__DEV__ ? 'development' : 'unknown'),
  isDevelopment: __DEV__,
  isProduction: process.env.EXPO_PUBLIC_APP_ENV === 'production',
} as const;
