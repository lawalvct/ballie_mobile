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
        'rgba(252, 252, 254, 0.98)',
        'rgba(249, 249, 252, 0.96)',
        'rgba(249, 250, 252, 0.95)',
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
        colors={['rgba(109, 59, 245, 0.42)', colors.border, 'rgba(83, 214, 238, 0.45)']}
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
        <Icon color={colors.ink} size={20} strokeWidth={2.15} />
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
        <Icon color={colors.white} size={21} strokeWidth={2.65} />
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
  const { colors, styles } = useThemedStyles(createStyles);
  const isLight = colors.surface === '#FFFFFF';
  const selectionGradient = isLight
    ? ([
        'rgba(235, 229, 250, 0.98)',
        'rgba(243, 239, 252, 0.94)',
        'rgba(252, 252, 255, 0.84)',
      ] as const)
    : (['rgba(41, 32, 68, 0.98)', 'rgba(35, 31, 58, 0.96)', 'rgba(24, 32, 51, 0.88)'] as const);

  return (
    <LinearGradient
      colors={selectionGradient}
      end={{ x: 1, y: 0.5 }}
      locations={[0, 0.68, 1]}
      pointerEvents="none"
      start={{ x: 0, y: 0.5 }}
      style={styles.selectionIsland}
    />
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backgroundFrame: {
      position: 'absolute',
      top: 12,
      right: 16,
      left: 16,
      shadowColor: colors.black,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.09,
      shadowRadius: 14,
      elevation: 6,
      borderRadius: 34,
      backgroundColor: colors.surface,
    },
    dockGlow: {
      position: 'absolute',
      top: -2,
      right: -2,
      bottom: -2,
      left: -2,
      borderRadius: 36,
      opacity: 0.28,
    },
    dockBorder: {
      flex: 1,
      padding: 1,
      borderRadius: 34,
    },
    dockSurface: {
      flex: 1,
      overflow: 'hidden',
      borderRadius: 33,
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
      width: 40,
      height: 40,
      borderRadius: 14,
      shadowColor: colors.primaryDark,
      shadowOffset: { width: 0, height: 7 },
      shadowOpacity: 0.26,
      shadowRadius: 8,
      elevation: 6,
      transform: [{ translateY: -12 }],
    },
    activeIconSurface: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.38)',
      borderRadius: 14,
    },
    activeIconHighlight: {
      position: 'absolute',
      top: 1,
      right: 6,
      left: 6,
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
      fontSize: 10.5,
      fontWeight: '700',
      textAlign: 'center',
    },
    selectionIsland: {
      position: 'absolute',
      top: -9,
      right: 2,
      bottom: -2,
      left: -4,
      borderTopWidth: 1,
      borderLeftWidth: 1,
      borderColor: 'rgba(109, 59, 245, 0.16)',
      borderRadius: 34,
    },
  });
