import { StyleSheet, Text, View } from 'react-native';

import type { LocalSyncStatus } from '@/database/repository';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

const labels: Record<LocalSyncStatus, string> = {
  draft: 'Draft', pending: 'Queued', synced: 'Synced', failed: 'Needs attention', conflict: 'Conflict',
};

export function SyncStatusBadge({ status }: { status: LocalSyncStatus }) {
  const { styles } = useThemedStyles(createStyles);
  const warning = status === 'pending' || status === 'draft';
  const danger = status === 'failed' || status === 'conflict';
  return (
    <View style={[styles.badge, warning && styles.warning, danger && styles.danger]}>
      <Text style={[styles.text, warning && styles.warningText, danger && styles.dangerText]}>{labels[status]}</Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  badge: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: colors.secondarySoft },
  warning: { backgroundColor: colors.warningSoft },
  danger: { backgroundColor: colors.dangerSoft },
  text: { color: colors.secondary, fontSize: 10, fontWeight: '800' },
  warningText: { color: colors.warningInk }, dangerText: { color: colors.danger },
});
