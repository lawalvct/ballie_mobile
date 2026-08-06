import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

const APP_LOCK_KEY = 'ballie.app-lock.enabled.v1';
const listeners = new Set<(enabled: boolean) => void>();

export async function isAppLockEnabled(): Promise<boolean> {
  return await SecureStore.getItemAsync(APP_LOCK_KEY) === 'true';
}

export async function setAppLockEnabled(enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(APP_LOCK_KEY, enabled ? 'true' : 'false', { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  listeners.forEach((listener) => listener(enabled));
}

export function subscribeAppLock(listener: (enabled: boolean) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function canUseAppLock(): Promise<boolean> {
  return await LocalAuthentication.hasHardwareAsync() && await LocalAuthentication.isEnrolledAsync();
}

export async function authenticateApp(): Promise<boolean> {
  const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock your company data', cancelLabel: 'Cancel', disableDeviceFallback: false });
  return result.success;
}
