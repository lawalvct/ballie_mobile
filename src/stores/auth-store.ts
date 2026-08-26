import { create } from 'zustand';

import * as authApi from '@/api/auth';
import { getApiErrorMessage } from '@/api/client';
import { clearSession, loadSession, saveSession } from '@/storage/session-vault';
import { useSyncStore } from '@/stores/sync-store';
import { unregisterBackgroundSync } from '@/sync/background';
import type { AuthSession, LoginData } from '@/types/api';

type AuthState = {
  status: 'hydrating' | 'signed-out' | 'signed-in';
  session: AuthSession | null;
  error: string | null;
  hydrate: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  expireSession: () => Promise<void>;
  clearError: () => void;
};

function toSession(data: LoginData): AuthSession {
  return { token: data.token, tokenType: data.token_type, tenant: data.tenant, user: data.user };
}

export const useAuthStore = create<AuthState>((set) => ({
  status: 'hydrating',
  session: null,
  error: null,
  hydrate: async () => {
    const session = await loadSession();
    set({ session, status: session ? 'signed-in' : 'signed-out' });
  },
  signIn: async (email, password) => {
    set({ error: null });
    try {
      const data = await authApi.login(email.trim().toLowerCase(), password);
      const session = toSession(data);
      await saveSession(session);
      set({ session, status: 'signed-in' });
    } catch (error) {
      set({ error: getApiErrorMessage(error), status: 'signed-out' });
      throw error;
    }
  },
  signOut: async () => {
    const session = useAuthStore.getState().session;
    // Revoking the token server-side is best effort: signing out of the device
    // must never depend on a reachable API, so it is not awaited here.
    if (session) void authApi.logout(session.tenant.slug, { token: session.token, tokenType: session.tokenType }).catch(() => undefined);
    await unregisterBackgroundSync().catch(() => undefined);
    await clearSession();
    useSyncStore.getState().reset();
    set({ session: null, status: 'signed-out', error: null });
  },
  expireSession: async () => {
    await unregisterBackgroundSync().catch(() => undefined);
    await clearSession();
    useSyncStore.getState().reset();
    set({ session: null, status: 'signed-out', error: 'Your session expired. Please sign in again.' });
  },
  clearError: () => set({ error: null }),
}));
