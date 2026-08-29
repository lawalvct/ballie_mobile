import { StyleSheet, View } from 'react-native';

import type { LocalSyncStatus } from '@/database/repository';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

const labels: Record<LocalSyncStatus, string> = {
  draft: 'Draft',
  pending: 'Queued',
  synced: 'Synced',
  failed: 'Needs attention',
  conflict: 'Conflict',
};

export function SyncStatusBadge({ status }: { status: LocalSyncStatus }) {
  const { styles } = useThemedStyles(createStyles);
  const warning = status === 'pending' || status === 'draft';
  const danger = status === 'failed' || status === 'conflict';
  return (
    <View
      accessible
      accessibilityLabel={`Sync status: ${labels[status]}`}
      accessibilityRole="image"
      style={[styles.indicator, warning && styles.warning, danger && styles.danger]}
    >
      <View style={[styles.dot, warning && styles.warningDot, danger && styles.dangerDot]} />
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    indicator: {
      width: 20,
      height: 20,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      backgroundColor: colors.secondarySoft,
    },
    warning: { backgroundColor: colors.warningSoft },
    danger: { backgroundColor: colors.dangerSoft },
    dot: {
      width: 8,
      height: 8,
      borderRadius: radius.pill,
      backgroundColor: colors.secondary,
    },
    warningDot: { backgroundColor: colors.warning },
    dangerDot: { backgroundColor: colors.danger },
  });
