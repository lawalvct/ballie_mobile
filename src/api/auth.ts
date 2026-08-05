import * as Device from 'expo-device';

import { apiClient } from '@/api/client';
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

export async function selectTenant(
  email: string,
  password: string,
  tenantId: number,
): Promise<LoginData> {
  const response = await apiClient.post<ApiEnvelope<LoginData>>('/auth/select-tenant', {
    email,
    password,
    tenant_id: tenantId,
    device_name: deviceName,
  });
  return response.data.data;
}
