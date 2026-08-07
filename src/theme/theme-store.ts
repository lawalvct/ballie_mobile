import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

export type AppThemeMode = 'light' | 'dark';

const THEME_KEY = 'ballie.app-theme';

type ThemeState = {
  mode: AppThemeMode;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setMode: (mode: AppThemeMode) => Promise<void>;
};

export const useThemeStore = create<ThemeState>((set) => ({
  mode: 'light',
  hydrated: false,
  hydrate: async () => {
    try {
      const stored = await SecureStore.getItemAsync(THEME_KEY);
      set({ mode: stored === 'dark' ? 'dark' : 'light', hydrated: true });
    } catch {
      set({ mode: 'light', hydrated: true });
    }
  },
  setMode: async (mode) => {
    set({ mode });
    await SecureStore.setItemAsync(THEME_KEY, mode);
  },
}));
