import { AlertTriangle, CloudOff, RefreshCw } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type Props = { compact?: boolean };

export function SyncPill({ compact = false }: Props) {
  const { colors, styles } = useThemedStyles(createStyles);
  const { status, sync, counts } = useSyncStore();
  const offline = status === 'offline';
  const syncing = status === 'syncing';
  const failed = status === 'error';
  const queued = counts.pending + counts.failed + counts.conflicts;
  const pending = queued > 0 && !offline && !failed;
  const label = syncing
    ? 'Syncing'
    : offline
      ? `Offline${queued ? `, ${queued} queued` : ''}`
      : failed
        ? `Sync failed${queued ? `, ${queued} queued` : ''}`
        : queued
          ? `${queued} pending`
          : 'Synced';
  const Icon = offline ? CloudOff : failed ? AlertTriangle : RefreshCw;
  const iconColor = failed
    ? colors.danger
    : offline || pending
      ? colors.warning
      : syncing
        ? colors.primary
        : colors.secondary;

  return (
    <Pressable
      accessibilityHint={syncing ? undefined : 'Runs a full sync'}
      accessibilityLabel={`${label}. ${syncing ? 'Sync in progress' : failed ? 'Retry sync' : 'Sync now'}`}
      accessibilityRole="button"
      accessibilityState={{ busy: syncing, disabled: syncing }}
      disabled={syncing}
      hitSlop={compact ? 4 : undefined}
      onPress={() => void sync()}
      style={({ pressed }) => [
        styles.pill,
        compact && styles.compact,
        syncing && styles.syncing,
        (offline || pending) && styles.warning,
        failed && styles.failed,
        pressed && styles.pressed,
      ]}
    >
      <Icon size={compact ? 17 : 14} color={iconColor} />
      {!compact ? (
        <Text
          style={[
            styles.label,
            syncing && styles.syncingLabel,
            (offline || pending) && styles.warningLabel,
            failed && styles.failedLabel,
          ]}
        >
          {label}
        </Text>
      ) : null}
      {compact && queued > 0 ? (
        <View style={[styles.countBadge, failed && styles.failedCountBadge]}>
          <Text style={styles.countText}>{queued > 99 ? '99+' : queued}</Text>
        </View>
      ) : null}
      {compact && failed && queued === 0 ? <View style={styles.errorDot} /> : null}
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    pill: {
      flexDirection: 'row',
      gap: 6,
      alignItems: 'center',
      backgroundColor: colors.secondarySoft,
      borderRadius: radius.pill,
      paddingHorizontal: 10,
      paddingVertical: 7,
    },
    compact: {
      width: 36,
      height: 36,
      justifyContent: 'center',
      paddingHorizontal: 0,
      paddingVertical: 0,
      borderWidth: 1,
      borderColor: colors.border,
    },
    syncing: { backgroundColor: colors.primarySoft },
    warning: { backgroundColor: colors.warningSoft },
    failed: { backgroundColor: colors.dangerSoft },
    pressed: { opacity: 0.72 },
    label: { color: colors.secondary, fontSize: 12, fontWeight: '700' },
    syncingLabel: { color: colors.primary },
    warningLabel: { color: colors.warning },
    failedLabel: { color: colors.danger },
    countBadge: {
      position: 'absolute',
      top: -4,
      right: -4,
      minWidth: 17,
      height: 17,
      paddingHorizontal: 4,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 9,
      backgroundColor: colors.warning,
      borderWidth: 2,
      borderColor: colors.surface,
    },
    failedCountBadge: { backgroundColor: colors.danger },
    countText: { color: colors.white, fontSize: 8, fontWeight: '900' },
    errorDot: {
      position: 'absolute',
      top: 1,
      right: 1,
      width: 9,
      height: 9,
      borderRadius: 5,
      backgroundColor: colors.danger,
      borderWidth: 2,
      borderColor: colors.surface,
    },
  });
