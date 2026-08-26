import * as Device from 'expo-device';

import { apiClient, tenantApiPath } from '@/api/client';
import type { ApiEnvelope, LoginData } from '@/types/api';

const deviceName = Device.deviceName ?? 'Ballie Mobile';

export async function login(email: string, password: string): Promise<LoginData> {
  const response = await apiClient.post<ApiEnvelope<LoginData>>('/auth/login', {
    email,
    password,
    device_name: deviceName,
  });
  return response.data.data;
}

// The caller clears the device session immediately, so the token is passed in
// explicitly rather than read from the vault by the request interceptor.
export async function logout(tenantSlug: string, auth?: { token: string; tokenType: string }): Promise<void> {
  await apiClient.post(tenantApiPath(tenantSlug, 'auth/logout'), null, {
    timeout: 8_000,
    ...(auth ? { headers: { Authorization: `${auth.tokenType} ${auth.token}` } } : {}),
  });
}
