import { CloudOff, RefreshCw } from 'lucide-react-native';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

export function SyncPill() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { status, sync, counts } = useSyncStore();
  const offline = status === 'offline';
  const queued = counts.pending + counts.failed + counts.conflicts;
  const label = status === 'syncing' ? 'Syncing' : offline ? `Offline${queued ? ` · ${queued} queued` : ''}` : status === 'error' ? 'Retry sync' : queued ? `${queued} pending` : 'Synced';
  const Icon = offline ? CloudOff : RefreshCw;
  return (
    <Pressable onPress={() => void sync()} style={[styles.pill, offline && styles.offline]}>
      <Icon size={14} color={offline ? colors.warning : colors.secondary} />
      <Text style={[styles.label, offline && styles.offlineLabel]}>{label}</Text>
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  pill: { flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: colors.secondarySoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 7 },
  offline: { backgroundColor: colors.warningSoft },
  label: { color: colors.secondary, fontSize: 12, fontWeight: '700' },
  offlineLabel: { color: colors.warning },
});
