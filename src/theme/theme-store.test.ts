import * as SecureStore from 'expo-secure-store';

import { useThemeStore } from '@/theme/theme-store';

const getItemAsync = jest.mocked(SecureStore.getItemAsync);
const setItemAsync = jest.mocked(SecureStore.setItemAsync);

describe('theme store', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useThemeStore.setState({ mode: 'light', hydrated: false });
  });

  it('uses light as the default theme', () => {
    expect(useThemeStore.getState().mode).toBe('light');
  });

  it('restores a saved dark theme', async () => {
    getItemAsync.mockResolvedValue('dark');

    await useThemeStore.getState().hydrate();

    expect(useThemeStore.getState()).toMatchObject({ mode: 'dark', hydrated: true });
  });

  it('persists theme changes', async () => {
    setItemAsync.mockResolvedValue(undefined);

    await useThemeStore.getState().setMode('dark');

    expect(useThemeStore.getState().mode).toBe('dark');
    expect(setItemAsync).toHaveBeenCalledWith('ballie.app-theme', 'dark');
  });
});
