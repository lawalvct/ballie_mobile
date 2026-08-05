import { create } from 'zustand';

import { runFullSync } from '@/sync/engine';

type SyncState = {
  status: 'idle' | 'syncing' | 'offline' | 'error';
  lastSyncedAt: string | null;
  sync: () => Promise<void>;
};

export const useSyncStore = create<SyncState>((set) => ({
  status: 'idle',
  lastSyncedAt: null,
  sync: async () => {
    set({ status: 'syncing' });
    try {
      await runFullSync();
      set({ status: 'idle', lastSyncedAt: new Date().toISOString() });
    } catch (error) {
      set({ status: error instanceof Error && error.message === 'Offline' ? 'offline' : 'error' });
    }
  },
}));
