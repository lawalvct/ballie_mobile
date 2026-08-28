import { LinearGradient } from 'expo-linear-gradient';
import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import type { ColorValue } from 'react-native';

import { type ThemeColors } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type FloatingTabBarBackgroundProps = {
  bottomPadding: number;
};

export function FloatingTabBarBackground({ bottomPadding }: FloatingTabBarBackgroundProps) {
  const { colors, styles } = useThemedStyles(createStyles);
  const isLight = colors.surface === '#FFFFFF';
  const surfaceGradient = isLight
    ? ([
        'rgba(255, 255, 255, 0.97)',
        'rgba(253, 252, 255, 0.95)',
        'rgba(247, 252, 255, 0.94)',
      ] as const)
    : (['rgba(24, 32, 51, 0.97)', 'rgba(25, 31, 51, 0.96)', 'rgba(15, 27, 43, 0.95)'] as const);

  return (
    <View pointerEvents="none" style={[styles.backgroundFrame, { bottom: bottomPadding }]}>
      <LinearGradient
        colors={['rgba(109, 59, 245, 0.18)', 'rgba(109, 59, 245, 0.04)', 'rgba(83, 214, 238, 0.2)']}
        end={{ x: 1, y: 0.5 }}
        start={{ x: 0, y: 0.5 }}
        style={styles.dockGlow}
      />
      <LinearGradient
        colors={['rgba(109, 59, 245, 0.7)', colors.primarySoft, 'rgba(83, 214, 238, 0.78)']}
        end={{ x: 1, y: 0.5 }}
        locations={[0, 0.52, 1]}
        start={{ x: 0, y: 0.5 }}
        style={styles.dockBorder}
      >
        <LinearGradient
          colors={surfaceGradient}
          end={{ x: 1, y: 1 }}
          locations={[0, 0.62, 1]}
          start={{ x: 0, y: 0 }}
          style={styles.dockSurface}
        >
          <View style={styles.dockHighlight} />
        </LinearGradient>
      </LinearGradient>
    </View>
  );
}

type FloatingTabIconProps = {
  focused: boolean;
  icon: LucideIcon;
};

export function FloatingTabIcon({ focused, icon: Icon }: FloatingTabIconProps) {
  const { colors, styles } = useThemedStyles(createStyles);

  if (!focused) {
    return (
      <View style={styles.inactiveIcon}>
        <Icon color={colors.ink} size={22} strokeWidth={2.15} />
      </View>
    );
  }

  return (
    <View style={styles.activeIconShadow}>
      <LinearGradient
        colors={[colors.primary, colors.primaryDark]}
        end={{ x: 1, y: 1 }}
        start={{ x: 0, y: 0 }}
        style={styles.activeIconSurface}
      >
        <View pointerEvents="none" style={styles.activeIconHighlight} />
        <Icon color={colors.white} size={23} strokeWidth={2.65} />
      </LinearGradient>
    </View>
  );
}

type FloatingTabLabelProps = {
  color: ColorValue;
  label: string;
};

export function FloatingTabLabel({ color, label }: FloatingTabLabelProps) {
  const { styles } = useThemedStyles(createStyles);

  return (
    <Text maxFontSizeMultiplier={1.25} numberOfLines={1} style={[styles.tabLabel, { color }]}>
      {label}
    </Text>
  );
}

export function FloatingTabSelectionIsland() {
  const { styles } = useThemedStyles(createStyles);

  return <View pointerEvents="none" style={styles.selectionIsland} />;
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backgroundFrame: {
      position: 'absolute',
      top: 12,
      right: 14,
      left: 14,
      shadowColor: colors.black,
      shadowOffset: { width: 0, height: 9 },
      shadowOpacity: 0.13,
      shadowRadius: 20,
      elevation: 11,
      borderRadius: 39,
      backgroundColor: colors.surface,
    },
    dockGlow: {
      position: 'absolute',
      top: -4,
      right: -4,
      bottom: -4,
      left: -4,
      borderRadius: 42,
      opacity: 0.68,
    },
    dockBorder: {
      flex: 1,
      padding: 1,
      borderRadius: 39,
    },
    dockSurface: {
      flex: 1,
      overflow: 'hidden',
      borderRadius: 37.5,
    },
    dockHighlight: {
      position: 'absolute',
      top: 1,
      right: 24,
      left: 24,
      height: 1,
      borderRadius: 999,
      backgroundColor: 'rgba(255, 255, 255, 0.88)',
    },
    activeIconShadow: {
      width: 48,
      height: 48,
      borderRadius: 17,
      shadowColor: colors.primaryDark,
      shadowOffset: { width: 0, height: 7 },
      shadowOpacity: 0.36,
      shadowRadius: 11,
      elevation: 9,
      transform: [{ translateY: -10 }],
    },
    activeIconSurface: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.38)',
      borderRadius: 17,
    },
    activeIconHighlight: {
      position: 'absolute',
      top: 1,
      right: 7,
      left: 7,
      height: 1,
      borderRadius: 999,
      backgroundColor: 'rgba(255, 255, 255, 0.58)',
    },
    inactiveIcon: {
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 17,
    },
    tabLabel: {
      maxWidth: '100%',
      marginTop: -1,
      fontSize: 11,
      fontWeight: '700',
      textAlign: 'center',
    },
    selectionIsland: {
      position: 'absolute',
      top: -7,
      right: 0,
      bottom: 0,
      left: 0,
      borderWidth: 1,
      borderColor: 'rgba(109, 59, 245, 0.12)',
      borderRadius: 32,
      backgroundColor: colors.primarySoft,
      shadowColor: colors.primaryDark,
      shadowOffset: { width: 0, height: -2 },
      shadowOpacity: 0.1,
      shadowRadius: 8,
      elevation: 2,
    },
  });
