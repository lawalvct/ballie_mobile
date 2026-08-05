import * as SecureStore from 'expo-secure-store';

import type { AuthSession } from '@/types/api';

const SESSION_KEY = 'ballie.auth.session.v1';
const STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

let cachedSession: AuthSession | null = null;

export const getCachedSession = () => cachedSession;

export async function loadSession(): Promise<AuthSession | null> {
  const serialized = await SecureStore.getItemAsync(SESSION_KEY, STORE_OPTIONS);
  if (!serialized) {
    cachedSession = null;
    return null;
  }

  try {
    cachedSession = JSON.parse(serialized) as AuthSession;
    return cachedSession;
  } catch {
    await SecureStore.deleteItemAsync(SESSION_KEY, STORE_OPTIONS);
    cachedSession = null;
    return null;
  }
}

export async function saveSession(session: AuthSession): Promise<void> {
  cachedSession = session;
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session), STORE_OPTIONS);
}

export async function clearSession(): Promise<void> {
  cachedSession = null;
  await SecureStore.deleteItemAsync(SESSION_KEY, STORE_OPTIONS);
}
