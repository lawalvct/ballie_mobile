import * as Application from 'expo-application';
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { apiClient, tenantApiPath } from '@/api/client';
import type { ApiEnvelope } from '@/types/api';
import type { BootstrapData, PullData, PushData, SyncMutation } from '@/sync/types';

const DEVICE_KEY = 'ballie.device.uuid.v1';

export async function getDeviceUuid(): Promise<string> {
  const existing = await SecureStore.getItemAsync(DEVICE_KEY);
  if (existing) return existing;
  const uuid = Crypto.randomUUID();
  await SecureStore.setItemAsync(DEVICE_KEY, uuid);
  return uuid;
}

export async function registerDevice(tenantSlug: string, deviceUuid: string): Promise<void> {
  await apiClient.post(tenantApiPath(tenantSlug, 'sync/register-device'), {
    device_uuid: deviceUuid,
    device_name: Device.deviceName ?? 'Ballie Mobile',
    platform: Platform.OS,
    app_version: Application.nativeApplicationVersion ?? '0.1.0',
    os_version: String(Platform.Version),
  });
}

export async function getBootstrap(tenantSlug: string): Promise<BootstrapData> {
  const response = await apiClient.get<ApiEnvelope<BootstrapData>>(tenantApiPath(tenantSlug, 'sync/bootstrap'));
  return response.data.data;
}

export async function pullTable(input: {
  tenantSlug: string; deviceUuid: string; table: string; lastPulledAt: string | null;
}): Promise<PullData> {
  const response = await apiClient.post<ApiEnvelope<PullData>>(tenantApiPath(input.tenantSlug, 'sync/pull'), {
    device_uuid: input.deviceUuid,
    last_pulled_at: input.lastPulledAt,
    tables: [input.table],
    limit: 500,
  });
  return response.data.data;
}

export async function pushMutations(
  tenantSlug: string, deviceUuid: string, mutations: SyncMutation[],
): Promise<PushData> {
  const response = await apiClient.post<ApiEnvelope<PushData>>(tenantApiPath(tenantSlug, 'sync/push'), {
    device_uuid: deviceUuid,
    mutations,
  });
  return response.data.data;
}
