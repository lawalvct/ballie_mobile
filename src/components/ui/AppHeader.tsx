import type { Href } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { type ThemeColors } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { goBack } from '@/navigation/go-back';

type Props = {
  title: string;
  subtitle?: string;
  back?: boolean;
  /** Where Back goes when there is no previous screen (deep link, refresh). */
  backHref?: Href;
  action?: React.ReactNode;
};

export function AppHeader({ title, subtitle, back, backHref, action }: Props) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.row}>
      {back ? (
        <Pressable accessibilityLabel="Go back" hitSlop={10} onPress={() => goBack(backHref)} style={styles.back}>
          <ArrowLeft size={22} color={colors.ink} />
        </Pressable>
      ) : null}
      <View style={styles.copy}>
        <Text numberOfLines={1} style={styles.title}>{title}</Text>
        {subtitle ? <Text numberOfLines={1} style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {action}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: { minHeight: 70, paddingTop: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
  back: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1 },
  title: { color: colors.ink, fontSize: 24, fontWeight: '800' },
  subtitle: { color: colors.inkMuted, fontSize: 12, marginTop: 3 },
});
