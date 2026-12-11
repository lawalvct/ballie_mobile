import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import type { Tabs } from 'expo-router/js-tabs';
import { useEffect, useState, type ComponentProps } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';

import { getTabBarMetrics, TAB_BAR_TOP_GUTTER } from '@/navigation/tab-bar-metrics';
import { useAppTheme } from '@/theme/use-theme';

export type FloatingTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const ICON_SIZE = 20;
const ITEM_SIZE = 46;
const DOCK_PADDING = 6;

// The pill grows and shrinks with a soft spring when the selected tab changes.
// Reanimated follows the system "reduce motion" setting for layout animations.
const pillTransition = LinearTransition.springify().damping(19).stiffness(210);

const palettes = {
  light: {
    dock: ['#231A3F', '#16112A'] as const,
    dockEdge: 'rgba(186, 166, 255, 0.22)',
    dockSheen: 'rgba(255, 255, 255, 0.16)',
    dockShadow: '0px 14px 30px -10px rgba(36, 20, 92, 0.55), 0px 4px 10px 0px rgba(23, 16, 48, 0.16)',
    pill: ['#8B66FF', '#6D3BF5', '#5228D6'] as const,
    pillGlow: '0px 6px 18px -4px rgba(109, 59, 245, 0.8)',
    icon: 'rgba(226, 219, 255, 0.62)',
  },
  dark: {
    dock: ['#29304B', '#1A2136'] as const,
    dockEdge: 'rgba(155, 123, 255, 0.30)',
    dockSheen: 'rgba(255, 255, 255, 0.10)',
    dockShadow: '0px 14px 30px -10px rgba(0, 0, 0, 0.75), 0px 4px 10px 0px rgba(0, 0, 0, 0.3)',
    pill: ['#A88BFF', '#8159F7', '#6A40EA'] as const,
    pillGlow: '0px 6px 18px -4px rgba(155, 123, 255, 0.7)',
    icon: 'rgba(214, 220, 240, 0.6)',
  },
};

function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, () => setVisible(true));
    const hide = Keyboard.addListener(hideEvent, () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return visible;
}

function tickHaptic() {
  if (Platform.OS === 'web') return;
  void Haptics.selectionAsync().catch(() => undefined);
}

export function FloatingTabBar({ state, descriptors, navigation, insets }: FloatingTabBarProps) {
  const { colors, isDark } = useAppTheme();
  const palette = isDark ? palettes.dark : palettes.light;
  const keyboardVisible = useKeyboardVisible();
  const metrics = getTabBarMetrics(insets.bottom);
  const focusedOptions = descriptors[state.routes[state.index].key].options;

  if (keyboardVisible && focusedOptions.tabBarHideOnKeyboard) return null;

  // expo-router hides `href: null` tabs by giving them `display: 'none'`.
  const visibleRoutes = state.routes.filter(
    (route) => StyleSheet.flatten(descriptors[route.key].options.tabBarItemStyle)?.display !== 'none',
  );

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.frame,
        {
          paddingTop: TAB_BAR_TOP_GUTTER,
          paddingBottom: metrics.paddingBottom,
          backgroundColor: colors.canvas,
        },
      ]}
    >
      <View accessibilityRole="tablist" style={[styles.dock, { boxShadow: palette.dockShadow }]}>
        <LinearGradient
          colors={palette.dock}
          end={{ x: 0.5, y: 1 }}
          pointerEvents="none"
          start={{ x: 0.5, y: 0 }}
          style={[styles.dockSurface, { borderColor: palette.dockEdge }]}
        />
        <View pointerEvents="none" style={[styles.dockSheen, { backgroundColor: palette.dockSheen }]} />

        {visibleRoutes.map((route) => {
          const { options } = descriptors[route.key];
          const focused = state.routes[state.index].key === route.key;
          const label =
            typeof options.tabBarLabel === 'string' ? options.tabBarLabel : (options.title ?? route.name);
          const iconColor = focused ? colors.white : palette.icon;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) {
              tickHaptic();
              navigation.navigate(route.name, route.params);
            }
          };

          const onLongPress = () => {
            navigation.emit({ type: 'tabLongPress', target: route.key });
          };

          return (
            <Animated.View key={route.key} layout={pillTransition}>
              <Pressable
                accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                hitSlop={{ top: 6, bottom: 6 }}
                onLongPress={onLongPress}
                onPress={onPress}
                style={({ pressed }) => [
                  styles.item,
                  focused ? styles.itemFocused : styles.itemIdle,
                  pressed && styles.itemPressed,
                ]}
                testID={options.tabBarButtonTestID}
              >
                {focused ? (
                  <Animated.View
                    entering={FadeIn.duration(220)}
                    pointerEvents="none"
                    style={[styles.pill, { boxShadow: palette.pillGlow }]}
                  >
                    <LinearGradient
                      colors={palette.pill}
                      end={{ x: 1, y: 1 }}
                      start={{ x: 0, y: 0 }}
                      style={styles.pillSurface}
                    />
                    <View style={styles.pillSheen} />
                  </Animated.View>
                ) : null}

                <View pointerEvents="none" style={styles.iconSlot}>
                  {options.tabBarIcon?.({ focused, color: iconColor, size: ICON_SIZE })}
                </View>

                {focused ? (
                  <Animated.Text
                    entering={FadeIn.duration(200).delay(70)}
                    maxFontSizeMultiplier={1.2}
                    numberOfLines={1}
                    style={styles.label}
                  >
                    {label}
                  </Animated.Text>
                ) : null}
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
    </View>
  );
}

// Explicit insets: StyleSheet.absoluteFillObject no longer exists in React Native 0.86.
const fill = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;

const styles = StyleSheet.create({
  frame: {
    alignItems: 'center',
  },
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    padding: DOCK_PADDING,
    borderRadius: 999,
  },
  dockSurface: {
    ...fill,
    borderWidth: 1,
    borderRadius: 999,
  },
  dockSheen: {
    position: 'absolute',
    top: 1,
    left: 22,
    right: 22,
    height: 1,
    borderRadius: 999,
  },
  item: {
    height: ITEM_SIZE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
  },
  itemIdle: {
    width: ITEM_SIZE,
  },
  itemFocused: {
    gap: 7,
    paddingLeft: 15,
    paddingRight: 17,
  },
  itemPressed: {
    transform: [{ scale: 0.94 }],
  },
  pill: {
    ...fill,
    borderRadius: 999,
  },
  pillSurface: {
    ...fill,
    borderRadius: 999,
  },
  pillSheen: {
    position: 'absolute',
    top: 1,
    left: 14,
    right: 14,
    height: 1,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.4)',
  },
  iconSlot: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
});
