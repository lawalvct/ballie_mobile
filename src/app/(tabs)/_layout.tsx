import { Redirect, useSegments } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Boxes, Calculator, Grid3X3, LayoutDashboard, UsersRound } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { BackHandler, Platform, Pressable, ToastAndroid } from 'react-native';
import type { PressableProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  FloatingTabBarBackground,
  FloatingTabIcon,
  FloatingTabLabel,
  FloatingTabSelectionIsland,
} from '@/navigation/FloatingTabBar';
import { primaryBusinessTab } from '@/features/shared/module-visibility';
import { getTabBarMetrics } from '@/navigation/tab-bar-metrics';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { useAppTheme } from '@/theme/use-theme';

export default function TabsLayout() {
  const { colors } = useAppTheme();
  const status = useAuthStore((state) => state.status);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const insets = useSafeAreaInsets();
  const segments = useSegments();
  const lastBackPress = useRef(0);
  const tabBarMetrics = getTabBarMetrics(insets.bottom);
  const businessTab = primaryBusinessTab(bootstrap?.tenant.enabled_modules);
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
      backBehavior="firstRoute"
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveBackgroundColor: 'transparent',
        tabBarActiveTintColor: colors.primary,
        tabBarAllowFontScaling: true,
        tabBarBackground: () => (
          <FloatingTabBarBackground bottomPadding={tabBarMetrics.paddingBottom} />
        ),
        tabBarButton: ({
          children,
          href: _href,
          hoverEffect: _hoverEffect,
          onPress,
          pressOpacity: _pressOpacity,
          ref: _ref,
          style,
          ...buttonProps
        }) => {
          const selected = buttonProps['aria-selected'] === true;

          return (
            <Pressable
              {...buttonProps}
              onPress={onPress as PressableProps['onPress']}
              style={({ pressed }) => [
                style,
                {
                  zIndex: selected ? 2 : 0,
                  overflow: 'visible',
                  borderRadius: 34,
                  backgroundColor: 'transparent',
                  opacity: pressed ? 0.86 : 1,
                },
              ]}
            >
              {selected ? <FloatingTabSelectionIsland /> : null}
              {children}
            </Pressable>
          );
        },
        tabBarInactiveBackgroundColor: 'transparent',
        tabBarInactiveTintColor: colors.inkMuted,
        tabBarIconStyle: { width: 48, height: 48 },
        tabBarItemStyle: {
          minHeight: 64,
          marginHorizontal: 2,
          marginVertical: 2,
          overflow: 'visible',
          borderRadius: 34,
        },
        tabBarStyle: {
          height: tabBarMetrics.height,
          paddingTop: 12,
          paddingRight: 20,
          paddingBottom: tabBarMetrics.paddingBottom,
          paddingLeft: 20,
          borderTopWidth: 0,
          backgroundColor: 'transparent',
          shadowOpacity: 0,
          elevation: 0,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Dashboard',
          tabBarAccessibilityLabel: 'Home tab',
          tabBarButtonTestID: 'bottom-tab-home',
          tabBarIcon: ({ focused }) => <FloatingTabIcon focused={focused} icon={LayoutDashboard} />,
          tabBarLabel: ({ color }) => <FloatingTabLabel color={color} label="Home" />,
        }}
      />
      <Tabs.Screen
        name="accounting"
        options={{
          title: 'Accounting',
          tabBarAccessibilityLabel: 'Accounting tab',
          tabBarButtonTestID: 'bottom-tab-accounting',
          tabBarIcon: ({ focused }) => <FloatingTabIcon focused={focused} icon={Calculator} />,
          tabBarLabel: ({ color }) => <FloatingTabLabel color={color} label="Accounting" />,
        }}
      />
      <Tabs.Screen
        name="crm"
        options={{
          href: businessTab === 'crm' ? undefined : null,
          title: 'CRM',
          tabBarAccessibilityLabel: 'CRM tab',
          tabBarButtonTestID: 'bottom-tab-crm',
          tabBarIcon: ({ focused }) => <FloatingTabIcon focused={focused} icon={UsersRound} />,
          tabBarLabel: ({ color }) => <FloatingTabLabel color={color} label="CRM" />,
        }}
      />
      <Tabs.Screen
        name="inventory"
        options={{
          href: businessTab === 'inventory' ? undefined : null,
          title: 'Inventory',
          tabBarAccessibilityLabel: 'Inventory tab',
          tabBarButtonTestID: 'bottom-tab-inventory',
          tabBarIcon: ({ focused }) => <FloatingTabIcon focused={focused} icon={Boxes} />,
          tabBarLabel: ({ color }) => <FloatingTabLabel color={color} label="Inventory" />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarAccessibilityLabel: 'More tab',
          tabBarButtonTestID: 'bottom-tab-more',
          tabBarIcon: ({ focused }) => <FloatingTabIcon focused={focused} icon={Grid3X3} />,
          tabBarLabel: ({ color }) => <FloatingTabLabel color={color} label="More" />,
        }}
      />
    </Tabs>
  );
}
