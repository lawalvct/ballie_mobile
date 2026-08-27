import { create } from 'zustand';

import { getApiErrorMessage } from '@/api/client';
import { getSyncCounts, loadMeta } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { getCachedSession } from '@/storage/session-vault';
import { runFullSync } from '@/sync/engine';
import { normalizeBootstrap } from '@/sync/types';
import type { BootstrapData } from '@/sync/types';

export type SyncCounts = { pending: number; failed: number; conflicts: number };

type SyncState = {
  status: 'idle' | 'syncing' | 'offline' | 'error';
  lastSyncedAt: string | null;
  bootstrap: BootstrapData | null;
  counts: SyncCounts;
  error: string | null;
  hydrateCached: () => Promise<void>;
  sync: () => Promise<void>;
  reset: () => void;
};

const emptyCounts: SyncCounts = { pending: 0, failed: 0, conflicts: 0 };

async function cachedState() {
  const session = getCachedSession();
  if (!session) return { bootstrap: null, counts: emptyCounts };
  const scopeKey = sessionScopeKey(session);
  const [bootstrap, counts] = await Promise.all([
    loadMeta<BootstrapData>(scopeKey, 'bootstrap'),
    getSyncCounts(scopeKey),
  ]);
  return { bootstrap: normalizeBootstrap(bootstrap), counts };
}

export const useSyncStore = create<SyncState>((set) => ({
  status: 'idle',
  lastSyncedAt: null,
  bootstrap: null,
  counts: emptyCounts,
  error: null,
  hydrateCached: async () => {
    const state = await cachedState();
    set(state);
  },
  sync: async () => {
    set({ status: 'syncing', error: null });
    try {
      const bootstrap = await runFullSync();
      const state = await cachedState();
      set({
        ...state,
        bootstrap: bootstrap ?? state.bootstrap,
        status: 'idle',
        error: null,
        lastSyncedAt: new Date().toISOString(),
      });
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : 'Sync failed';
      const message = rawMessage === 'Offline' ? rawMessage : getApiErrorMessage(error);
      const state = await cachedState();
      set({
        ...state,
        status: message === 'Offline' ? 'offline' : 'error',
        error: message,
      });
    }
  },
  reset: () => set({
    status: 'idle', lastSyncedAt: null, bootstrap: null, counts: emptyCounts, error: null,
  }),
}));

export function hasPermission(permission: string): boolean {
  const bootstrap = useSyncStore.getState().bootstrap;
  return bootstrap?.user.role === 'owner' || bootstrap?.permissions.includes(permission) === true;
}

export function hasModule(module: string): boolean {
  const bootstrap = useSyncStore.getState().bootstrap;
  const modules = bootstrap?.tenant.enabled_modules;
  return !Array.isArray(modules) || modules.includes(module);
}
