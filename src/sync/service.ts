import * as Application from 'expo-application';
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { apiClient, tenantApiPath } from '@/api/client';
import { scopedSecureStoreKey } from '@/storage/scoped-secure-store-key';
import type { ApiEnvelope } from '@/types/api';
import { normalizeBootstrap } from '@/sync/types';
import type { BootstrapData, PullData, PushData, SyncMutation } from '@/sync/types';

const DEVICE_KEY = 'ballie.device.uuid.v2';
const PUSH_TOKEN_KEY = 'ballie.notifications.push-token.v1';
const PUSH_ENABLED_KEY = 'ballie.notifications.enabled.v1';

async function getScopedItem(namespace: string, scopeKey: string): Promise<string | null> {
  return await SecureStore.getItemAsync(scopedSecureStoreKey(namespace, scopeKey));
}

async function setScopedItem(namespace: string, scopeKey: string, value: string): Promise<void> {
  await SecureStore.setItemAsync(scopedSecureStoreKey(namespace, scopeKey), value);
}

async function deleteScopedItem(namespace: string, scopeKey: string): Promise<void> {
  await SecureStore.deleteItemAsync(scopedSecureStoreKey(namespace, scopeKey));
}

export async function getDeviceUuid(scopeKey: string): Promise<string> {
  const existing = await getScopedItem(DEVICE_KEY, scopeKey);
  if (existing) return existing;
  const uuid = Crypto.randomUUID();
  await setScopedItem(DEVICE_KEY, scopeKey, uuid);
  return uuid;
}

export async function registerDevice(tenantSlug: string, deviceUuid: string, scopeKey: string, pushToken?: string | null): Promise<void> {
  const notificationEnabled = await getScopedItem(PUSH_ENABLED_KEY, scopeKey);
  const storedPushToken = pushToken === undefined
    ? await getScopedItem(PUSH_TOKEN_KEY, scopeKey)
    : pushToken;
  const payload: Record<string, unknown> = {
    device_uuid: deviceUuid,
    device_name: Device.deviceName ?? 'Ballie Mobile',
    platform: Platform.OS,
    app_version: Application.nativeApplicationVersion ?? '0.1.0',
    os_version: String(Platform.Version),
  };
  if (storedPushToken !== null) payload.push_token = storedPushToken;
  if (pushToken === null || notificationEnabled === '0') payload.push_token = null;
  await apiClient.post(tenantApiPath(tenantSlug, 'sync/register-device'), payload);
}

export async function savePushToken(scopeKey: string, token: string | null): Promise<void> {
  if (token) await setScopedItem(PUSH_TOKEN_KEY, scopeKey, token);
  else await deleteScopedItem(PUSH_TOKEN_KEY, scopeKey);
  await setScopedItem(PUSH_ENABLED_KEY, scopeKey, token ? '1' : '0');
}

export async function isPushEnabled(scopeKey: string): Promise<boolean> {
  return await getScopedItem(PUSH_ENABLED_KEY, scopeKey) === '1';
}

export async function getBootstrap(tenantSlug: string): Promise<BootstrapData> {
  const response = await apiClient.get<ApiEnvelope<BootstrapData>>(tenantApiPath(tenantSlug, 'sync/bootstrap'));
  return normalizeBootstrap(response.data.data);
}

export async function getCompanyLogoUrl(tenantSlug: string): Promise<string | null> {
  type BrandingPayload = {
    branding?: { logo?: string | null; logo_url?: string | null; logo_path?: string | null };
    logo?: string | null;
    logo_url?: string | null;
  };
  const response = await apiClient.get<ApiEnvelope<BrandingPayload>>(
    tenantApiPath(tenantSlug, 'settings/company/branding'),
  );
  const data = response.data.data;
  const candidates = [data.branding?.logo_url, data.branding?.logo, data.logo_url, data.logo];
  return candidates.find((value): value is string => typeof value === 'string' && value.trim() !== '')?.trim() ?? null;
}

export async function pullTable(input: {
  tenantSlug: string;
  deviceUuid: string;
  table: string;
  lastPulledAt: string | null;
  cursor: string | null;
  deletionCursor: string | null;
}): Promise<PullData> {
  const response = await apiClient.post<ApiEnvelope<PullData>>(tenantApiPath(input.tenantSlug, 'sync/pull'), {
    device_uuid: input.deviceUuid,
    last_pulled_at: input.lastPulledAt,
    cursors: input.cursor ? { [input.table]: input.cursor } : undefined,
    deletion_cursors: input.deletionCursor ? { [input.table]: input.deletionCursor } : undefined,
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
