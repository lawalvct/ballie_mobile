import { router, type Href } from 'expo-router';
import { ChevronRight, ExternalLink, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type ActionItemBase = {
  label: string;
  caption: string;
  icon: LucideIcon;
  color?: string;
  soft?: string;
};

export type ActionItem = ActionItemBase &
  (
    | { href: Href; onPress?: never; external?: false }
    | { href?: never; onPress: () => void; external: true }
  );

export function ActionGrid({ items }: { items: ActionItem[] }) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.grid}>
      {items.map(
        ({
          label,
          caption,
          icon: Icon,
          href,
          onPress,
          external,
          color = colors.primary,
          soft = colors.primarySoft,
        }) => (
          <Pressable
            key={label}
            accessibilityLabel={`${label}${external ? ', opens on web' : ''}`}
            accessibilityRole={external ? 'link' : 'button'}
            onPress={() => {
              if (onPress) onPress();
              else if (href) router.push(href);
            }}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
          >
            <View style={[styles.icon, { backgroundColor: soft }]}>
              <Icon size={21} color={color} />
            </View>
            <View style={styles.copy}>
              <Text style={styles.label}>{label}</Text>
              <Text numberOfLines={2} style={styles.caption}>
                {caption}
              </Text>
            </View>
            {external ? (
              <ExternalLink size={17} color={colors.inkMuted} />
            ) : (
              <ChevronRight size={17} color={colors.inkMuted} />
            )}
          </Pressable>
        ),
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    grid: { gap: 12 },
    card: {
      minHeight: 78,
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      padding: 14,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      ...shadow.card,
    },
    pressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
    icon: {
      width: 44,
      height: 44,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    copy: { flex: 1 },
    label: { color: colors.ink, fontSize: 15, fontWeight: '800' },
    caption: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 3 },
  });
