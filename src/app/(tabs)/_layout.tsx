import { Redirect, Tabs, useSegments } from 'expo-router';
import { Calculator, Grid3X3, LayoutDashboard, UsersRound } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { BackHandler, Platform, ToastAndroid } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getTabBarMetrics } from '@/navigation/tab-bar-metrics';
import { useAuthStore } from '@/stores/auth-store';
import { useAppTheme } from '@/theme/use-theme';

export default function TabsLayout() {
  const { colors } = useAppTheme();
  const status = useAuthStore((state) => state.status);
  const insets = useSafeAreaInsets();
  const segments = useSegments();
  const lastBackPress = useRef(0);
  const tabBarMetrics = getTabBarMetrics(insets.bottom);
  const isDashboard = segments.length === 1 && segments[0] === '(tabs)';

  useEffect(() => {
    lastBackPress.current = 0;
    if (Platform.OS !== 'android' || !isDashboard) return;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      const now = Date.now();
      if (now - lastBackPress.current <= 2_000) {
        BackHandler.exitApp();
        return true;
      }

      lastBackPress.current = now;
      ToastAndroid.show('Press back again to exit Ballie', ToastAndroid.SHORT);
      return true;
    });

    return () => subscription.remove();
  }, [isDashboard]);

  if (status === 'signed-out') return <Redirect href="/(auth)/login" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: '#8A91A3',
        tabBarStyle: {
          height: tabBarMetrics.height,
          paddingTop: 8,
          paddingBottom: tabBarMetrics.paddingBottom,
          borderTopColor: colors.border,
          backgroundColor: colors.surface,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Dashboard',
          tabBarIcon: ({ color }) => <LayoutDashboard size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="accounting"
        options={{
          title: 'Accounting',
          tabBarIcon: ({ color }) => <Calculator size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="sales"
        options={{
          title: 'CRM',
          tabBarIcon: ({ color }) => <UsersRound size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarIcon: ({ color }) => <Grid3X3 size={22} color={color} />,
        }}
      />
    </Tabs>
  );
}
