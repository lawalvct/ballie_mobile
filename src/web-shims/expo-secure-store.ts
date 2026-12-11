/**
 * WEB PREVIEW ONLY. Metro swaps this in for `expo-secure-store` when the
 * platform is web (see metro.config.js). Android and iOS never load it.
 *
 * Values are kept in the browser's localStorage, which is NOT encrypted.
 * Use it only for local QA in a browser; never ship a public web build on it.
 */
import type { SecureStoreOptions } from 'expo-secure-store';

export type { SecureStoreOptions };

const PREFIX = 'ballie.web-preview.securestore.';

// Same names as the native module. The values do nothing on web.
export const AFTER_FIRST_UNLOCK = 0;
export const AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY = 1;
export const ALWAYS = 2;
export const WHEN_PASSCODE_SET_THIS_DEVICE_ONLY = 3;
export const ALWAYS_THIS_DEVICE_ONLY = 4;
export const WHEN_UNLOCKED = 5;
export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 6;

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

const memory = new Map<string, string>();

function storageKey(key: string, options?: SecureStoreOptions): string {
  const service = options?.keychainService ? `${options.keychainService}.` : '';
  return `${PREFIX}${service}${key}`;
}

export async function isAvailableAsync(): Promise<boolean> {
  return true;
}

export function canUseBiometricAuthentication(): boolean {
  return false;
}

export function getItem(key: string, options?: SecureStoreOptions): string | null {
  const fullKey = storageKey(key, options);
  const store = storage();
  return store ? store.getItem(fullKey) : (memory.get(fullKey) ?? null);
}

export function setItem(key: string, value: string, options?: SecureStoreOptions): void {
  const fullKey = storageKey(key, options);
  const store = storage();
  if (store) store.setItem(fullKey, value);
  else memory.set(fullKey, value);
}

export async function getItemAsync(key: string, options?: SecureStoreOptions): Promise<string | null> {
  return getItem(key, options);
}

export async function setItemAsync(key: string, value: string, options?: SecureStoreOptions): Promise<void> {
  setItem(key, value, options);
}

export async function deleteItemAsync(key: string, options?: SecureStoreOptions): Promise<void> {
  const fullKey = storageKey(key, options);
  const store = storage();
  if (store) store.removeItem(fullKey);
  else memory.delete(fullKey);
}
