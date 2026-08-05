import { Redirect, Tabs } from 'expo-router';
import { Grid3X3, House, ReceiptText, WalletCards } from 'lucide-react-native';

import { useAuthStore } from '@/stores/auth-store';
import { colors } from '@/theme/tokens';

export default function TabsLayout() {
  const status = useAuthStore((state) => state.status);
  if (status === 'signed-out') return <Redirect href="/(auth)/login" />;

  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: '#8A91A3', tabBarStyle: { height: 68, paddingTop: 8, paddingBottom: 8, borderTopColor: colors.border, backgroundColor: colors.surface }, tabBarLabelStyle: { fontSize: 11, fontWeight: '600' } }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color }) => <House size={22} color={color} /> }} />
      <Tabs.Screen name="sales" options={{ title: 'Sales', tabBarIcon: ({ color }) => <ReceiptText size={22} color={color} /> }} />
      <Tabs.Screen name="money" options={{ title: 'Money', tabBarIcon: ({ color }) => <WalletCards size={22} color={color} /> }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: ({ color }) => <Grid3X3 size={22} color={color} /> }} />
    </Tabs>
  );
}
