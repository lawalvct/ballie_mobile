import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { apiClient } from '@/api/client';
import {
  getDeviceUuid,
  isPushEnabled,
  registerDevice,
  savePushToken,
} from '@/sync/service';

jest.mock('@/api/client', () => ({
  apiClient: { get: jest.fn(), post: jest.fn() },
  tenantApiPath: (tenantSlug: string, path: string) => `/tenants/${tenantSlug}/${path}`,
}));

const getItemAsync = jest.mocked(SecureStore.getItemAsync);
const setItemAsync = jest.mocked(SecureStore.setItemAsync);
const deleteItemAsync = jest.mocked(SecureStore.deleteItemAsync);
const post = jest.mocked(apiClient.post);

describe('scoped SecureStore sync state', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getItemAsync.mockResolvedValue(null);
    setItemAsync.mockResolvedValue();
    deleteItemAsync.mockResolvedValue();
    post.mockResolvedValue({ data: {} });
  });

  it('stores a device UUID under a valid scoped key', async () => {
    const uuid = '11111111-2222-4333-8444-555555555555';
    jest.spyOn(Crypto, 'randomUUID').mockReturnValueOnce(uuid);

    await expect(getDeviceUuid('7:12')).resolves.toBe(uuid);

    expect(getItemAsync).toHaveBeenCalledWith('ballie.device.uuid.v2.u7.t12');
    expect(setItemAsync).toHaveBeenCalledWith('ballie.device.uuid.v2.u7.t12', uuid);
  });

  it('uses valid scoped keys for push state and device registration', async () => {
    await savePushToken('7:12', 'ExponentPushToken[test]');
    await expect(isPushEnabled('7:12')).resolves.toBe(false);
    await registerDevice('demo', 'device-uuid', '7:12');

    const keys = [
      ...getItemAsync.mock.calls.map(([key]) => key),
      ...setItemAsync.mock.calls.map(([key]) => key),
      ...deleteItemAsync.mock.calls.map(([key]) => key),
    ];
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every((key) => /^[A-Za-z0-9._-]+$/.test(key))).toBe(true);
    expect(post).toHaveBeenCalledWith(
      '/tenants/demo/sync/register-device',
      expect.objectContaining({ device_uuid: 'device-uuid' }),
    );
  });

  it('rejects an empty scope before SecureStore is called', async () => {
    await expect(getDeviceUuid('')).rejects.toThrow('numeric userId:tenantId');
    expect(getItemAsync).not.toHaveBeenCalled();
  });
});
