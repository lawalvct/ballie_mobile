import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Boxes, Calculator, Grid3X3, LayoutDashboard, UsersRound } from 'lucide-react-native';

import { primaryBusinessTab } from '@/features/shared/module-visibility';
import { FloatingTabBar } from '@/navigation/FloatingTabBar';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';

const TAB_ICON_STROKE = 2.2;

export default function TabsLayout() {
  const status = useAuthStore((state) => state.status);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const businessTab = primaryBusinessTab(bootstrap?.tenant.enabled_modules);

  // Android Back (including double-press to exit) is handled app-wide by
  // useAndroidBackPolicy in the root layout.

  if (status === 'signed-out') return <Redirect href="/(auth)/login" />;

  return (
    <Tabs
      backBehavior="firstRoute"
      screenOptions={{ headerShown: false, tabBarHideOnKeyboard: true }}
      tabBar={(props) => <FloatingTabBar {...props} />}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Dashboard',
          tabBarAccessibilityLabel: 'Home tab',
          tabBarButtonTestID: 'bottom-tab-home',
          tabBarIcon: ({ color, size }) => (
            <LayoutDashboard color={color} size={size} strokeWidth={TAB_ICON_STROKE} />
          ),
          tabBarLabel: 'Home',
        }}
      />
      <Tabs.Screen
        name="accounting"
        options={{
          title: 'Accounting',
          tabBarAccessibilityLabel: 'Accounting tab',
          tabBarButtonTestID: 'bottom-tab-accounting',
          tabBarIcon: ({ color, size }) => (
            <Calculator color={color} size={size} strokeWidth={TAB_ICON_STROKE} />
          ),
          tabBarLabel: 'Accounting',
        }}
      />
      <Tabs.Screen
        name="crm"
        options={{
          href: businessTab === 'crm' ? undefined : null,
          title: 'CRM',
          tabBarAccessibilityLabel: 'CRM tab',
          tabBarButtonTestID: 'bottom-tab-crm',
          tabBarIcon: ({ color, size }) => (
            <UsersRound color={color} size={size} strokeWidth={TAB_ICON_STROKE} />
          ),
          tabBarLabel: 'CRM',
        }}
      />
      <Tabs.Screen
        name="inventory"
        options={{
          href: businessTab === 'inventory' ? undefined : null,
          title: 'Inventory',
          tabBarAccessibilityLabel: 'Inventory tab',
          tabBarButtonTestID: 'bottom-tab-inventory',
          tabBarIcon: ({ color, size }) => (
            <Boxes color={color} size={size} strokeWidth={TAB_ICON_STROKE} />
          ),
          tabBarLabel: 'Inventory',
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarAccessibilityLabel: 'More tab',
          tabBarButtonTestID: 'bottom-tab-more',
          tabBarIcon: ({ color, size }) => (
            <Grid3X3 color={color} size={size} strokeWidth={TAB_ICON_STROKE} />
          ),
          tabBarLabel: 'More',
        }}
      />
    </Tabs>
  );
}
