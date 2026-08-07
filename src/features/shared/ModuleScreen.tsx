import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type Props = { title: string; subtitle: string; emptyTitle: string; emptyText: string; action: string; icon: LucideIcon };

export function ModuleScreen({ title, subtitle, emptyTitle, emptyText, action, icon: Icon }: Props) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <Screen contentContainerStyle={styles.content}>
      <Text style={styles.title}>{title}</Text><Text style={styles.subtitle}>{subtitle}</Text>
      <View style={styles.card}>
        <View style={styles.icon}><Icon size={30} color={colors.primary} /></View>
        <Text style={styles.emptyTitle}>{emptyTitle}</Text><Text style={styles.emptyText}>{emptyText}</Text>
        <Button label={action} style={styles.button} disabled />
        <Text style={styles.phaseNote}>This action will be connected in the next development phase.</Text>
      </View>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  content: { flexGrow: 1 }, title: { color: colors.ink, fontSize: 27, fontWeight: '800', marginTop: 16 }, subtitle: { color: colors.inkMuted, fontSize: 14, marginTop: 5 },
  card: { marginTop: 28, backgroundColor: colors.surface, borderRadius: radius.lg, padding: 26, alignItems: 'center', ...shadow.card }, icon: { width: 64, height: 64, borderRadius: 21, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: colors.ink, fontSize: 19, fontWeight: '800', marginTop: 18 }, emptyText: { color: colors.inkMuted, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 7 },
  button: { width: '100%', marginTop: 24 }, phaseNote: { color: colors.inkMuted, fontSize: 11, textAlign: 'center', marginTop: 10 },
});
