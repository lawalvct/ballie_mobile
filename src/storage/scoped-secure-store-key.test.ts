import { scopedSecureStoreKey } from '@/storage/scoped-secure-store-key';

describe('scopedSecureStoreKey', () => {
  it('maps the database scope to Expo-supported key characters', () => {
    const key = scopedSecureStoreKey('ballie.device.uuid.v2', '7:12');

    expect(key).toBe('ballie.device.uuid.v2.u7.t12');
    expect(key).toMatch(/^[A-Za-z0-9._-]+$/);
  });

  it('keeps distinct user and tenant scopes distinct', () => {
    expect(scopedSecureStoreKey('ballie.test', '7:12')).not.toBe(
      scopedSecureStoreKey('ballie.test', '71:2'),
    );
  });

  it('rejects malformed scopes and namespaces before SecureStore is called', () => {
    expect(() => scopedSecureStoreKey('ballie.test', '')).toThrow('numeric userId:tenantId');
    expect(() => scopedSecureStoreKey('ballie.test', '7_12')).toThrow('numeric userId:tenantId');
    expect(() => scopedSecureStoreKey('ballie:test', '7:12')).toThrow('namespace');
  });
});
