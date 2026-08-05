import { Redirect, Tabs } from 'expo-router';
import { Grid3X3, House, ReceiptText, WalletCards } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getTabBarMetrics } from '@/navigation/tab-bar-metrics';
import { useAuthStore } from '@/stores/auth-store';
import { colors } from '@/theme/tokens';

export default function TabsLayout() {
  const status = useAuthStore((state) => state.status);
  const insets = useSafeAreaInsets();
  const tabBarMetrics = getTabBarMetrics(insets.bottom);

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
          title: 'Home',
          tabBarIcon: ({ color }) => <House size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="sales"
        options={{
          title: 'Sales',
          tabBarIcon: ({ color }) => <ReceiptText size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="money"
        options={{
          title: 'Money',
          tabBarIcon: ({ color }) => <WalletCards size={22} color={color} />,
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
