import { router, type Href } from 'expo-router';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

export type ActionItem = { label: string; caption: string; icon: LucideIcon; href: Href; color?: string; soft?: string };

export function ActionGrid({ items }: { items: ActionItem[] }) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.grid}>
      {items.map(({ label, caption, icon: Icon, href, color = colors.primary, soft = colors.primarySoft }) => (
        <Pressable key={label} accessibilityRole="button" onPress={() => router.push(href)} style={styles.card}>
          <View style={[styles.icon, { backgroundColor: soft }]}><Icon size={21} color={color} /></View>
          <View style={styles.copy}><Text style={styles.label}>{label}</Text><Text numberOfLines={2} style={styles.caption}>{caption}</Text></View>
          <ChevronRight size={17} color={colors.inkMuted} />
        </Pressable>
      ))}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  grid: { gap: 12 }, card: { minHeight: 78, backgroundColor: colors.surface, borderRadius: radius.md, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, ...shadow.card },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }, copy: { flex: 1 },
  label: { color: colors.ink, fontSize: 15, fontWeight: '800' }, caption: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 3 },
});
