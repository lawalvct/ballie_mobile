import { create } from 'zustand';

import * as authApi from '@/api/auth';
import { getApiErrorMessage } from '@/api/client';
import { clearSession, loadSession, saveSession } from '@/storage/session-vault';
import type { AuthSession, LoginData, WorkspaceOption } from '@/types/api';

type PendingLogin = { email: string; password: string; workspaces: WorkspaceOption[] };
type AuthState = {
  status: 'hydrating' | 'signed-out' | 'signed-in';
  session: AuthSession | null;
  pendingLogin: PendingLogin | null;
  error: string | null;
  hydrate: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  chooseWorkspace: (tenantId: number) => Promise<void>;
  signOut: () => Promise<void>;
  clearError: () => void;
};

function isWorkspaceChoice(data: LoginData): data is Extract<LoginData, { multiple_tenants: true }> {
  return 'multiple_tenants' in data && data.multiple_tenants === true;
}

function toSession(data: Exclude<LoginData, { multiple_tenants: true }>): AuthSession {
  return { token: data.token, tokenType: data.token_type, tenant: data.tenant, user: data.user };
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'hydrating', session: null, pendingLogin: null, error: null,
  hydrate: async () => {
    const session = await loadSession();
    set({ session, status: session ? 'signed-in' : 'signed-out' });
  },
  signIn: async (email, password) => {
    set({ error: null });
    try {
      const data = await authApi.login(email.trim().toLowerCase(), password);
      if (isWorkspaceChoice(data)) {
        set({ pendingLogin: { email: data.email, password, workspaces: data.tenants } });
        return;
      }
      const session = toSession(data);
      await saveSession(session);
      set({ session, pendingLogin: null, status: 'signed-in' });
    } catch (error) {
      set({ error: getApiErrorMessage(error), status: 'signed-out' });
      throw error;
    }
  },
  chooseWorkspace: async (tenantId) => {
    const pending = get().pendingLogin;
    if (!pending) return;
    try {
      const data = await authApi.selectTenant(pending.email, pending.password, tenantId);
      if (isWorkspaceChoice(data)) throw new Error('Workspace selection was not accepted.');
      const session = toSession(data);
      await saveSession(session);
      set({ session, pendingLogin: null, status: 'signed-in', error: null });
    } catch (error) {
      set({ error: getApiErrorMessage(error) });
      throw error;
    }
  },
  signOut: async () => {
    await clearSession();
    set({ session: null, pendingLogin: null, status: 'signed-out', error: null });
  },
  clearError: () => set({ error: null }),
}));
