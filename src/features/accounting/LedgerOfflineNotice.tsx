import { CloudOff, Database, RefreshCw, TriangleAlert } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type Props = {
  ready: boolean;
  lastSyncedAt: string | null;
};

function syncedLabel(value: string | null): string {
  if (!value) return 'not synced yet';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'previously synced' : date.toLocaleString();
}

export function LedgerOfflineNotice({ ready, lastSyncedAt }: Props) {
  const { colors, styles } = useThemedStyles(createStyles);
  const status = useSyncStore((state) => state.status);
  const sync = useSyncStore((state) => state.sync);
  const offline = status === 'offline';
  const failed = status === 'error';
  const syncing = status === 'syncing';
  const Icon = offline ? CloudOff : failed ? TriangleAlert : syncing ? RefreshCw : Database;
  const title = syncing
    ? 'Refreshing offline accounts'
    : !ready
      ? 'Offline copy not ready'
      : offline
        ? 'Viewing saved account data'
        : failed
          ? 'Showing saved account data'
          : 'Available offline';
  const detail = !ready
    ? 'Connect and sync once to save accounts and ledger entries on this device.'
    : `${offline || failed ? 'Last synced' : 'Updated'} ${syncedLabel(lastSyncedAt)}.`;

  return (
    <View style={[styles.notice, (offline || failed || !ready) && styles.warningNotice]}>
      <Icon size={17} color={offline || failed || !ready ? colors.warning : colors.secondary} />
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.detail}>{detail}</Text>
      </View>
      {!syncing ? (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => void sync()}>
          <Text style={styles.action}>Sync</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    notice: {
      minHeight: 58,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 12,
      paddingVertical: 9,
      marginTop: 3,
      borderRadius: radius.md,
      backgroundColor: colors.secondarySoft,
    },
    warningNotice: { backgroundColor: colors.warningSoft },
    copy: { flex: 1 },
    title: { color: colors.ink, fontSize: 10, fontWeight: '900' },
    detail: { color: colors.inkMuted, fontSize: 8, lineHeight: 12, marginTop: 2 },
    action: { color: colors.primary, fontSize: 10, fontWeight: '900' },
  });
