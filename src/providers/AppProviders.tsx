import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import NetInfo from '@react-native-community/netinfo';
import type { PropsWithChildren } from 'react';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { getDatabase } from '@/database';
import { setUnauthorizedHandler } from '@/api/session-events';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { registerBackgroundSync } from '@/sync/background';
import { AppLockGate } from '@/security/AppLockGate';
import { initializeNotifications, subscribeToNotificationResponses } from '@/notifications/push';
import { useThemeStore } from '@/theme/theme-store';

export function AppProviders({ children }: PropsWithChildren) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 60_000 } } }));
  const status = useAuthStore((state) => state.status);
  const hydrate = useAuthStore((state) => state.hydrate);
  const sync = useSyncStore((state) => state.sync);
  const hydrateCached = useSyncStore((state) => state.hydrateCached);
  const expireSession = useAuthStore((state) => state.expireSession);
  const hydrateTheme = useThemeStore((state) => state.hydrate);

  useEffect(() => { void Promise.all([hydrate(), getDatabase()]); }, [hydrate]);
  useEffect(() => { void hydrateTheme(); }, [hydrateTheme]);
  useEffect(() => {
    void initializeNotifications();
    return subscribeToNotificationResponses();
  }, []);
  useEffect(() => {
    setUnauthorizedHandler(() => { void expireSession(); });
    return () => setUnauthorizedHandler(null);
  }, [expireSession]);
  useEffect(() => {
    if (status !== 'signed-in') return;
    void hydrateCached();
    void registerBackgroundSync();
    void sync();
  }, [hydrateCached, status, sync]);
  useEffect(() => {
    if (status !== 'signed-in') return;

    let hasNetworkSnapshot = false;
    let wasOnline = false;
    const unsubscribeNetwork = NetInfo.addEventListener((state) => {
      const online = state.isConnected === true && state.isInternetReachable !== false;
      if (hasNetworkSnapshot && online && !wasOnline) void sync();
      hasNetworkSnapshot = true;
      wasOnline = online;
    });
    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') void sync();
    });

    return () => {
      unsubscribeNetwork();
      appStateSubscription.remove();
    };
  }, [status, sync]);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}><AppLockGate>{children}</AppLockGate></QueryClientProvider>
    </SafeAreaProvider>
  );
}
