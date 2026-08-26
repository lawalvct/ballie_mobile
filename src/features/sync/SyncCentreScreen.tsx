import { useFocusEffect } from 'expo-router';
import { AlertTriangle, CheckCircle2, CloudOff, RefreshCw } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { listConflicts, listOutbox, retryFailedOutbox, type ConflictItem, type OutboxItem } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

export function SyncCentreScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const { status, sync, lastSyncedAt, error } = useSyncStore();
  const scopeKey = session ? sessionScopeKey(session) : null;
  const [outbox, setOutbox] = useState<OutboxItem[]>([]); const [conflicts, setConflicts] = useState<ConflictItem[]>([]);
  const load = useCallback(async () => { if (!scopeKey) return; const [queued, clashes] = await Promise.all([listOutbox(scopeKey), listConflicts(scopeKey)]); setOutbox(queued); setConflicts(clashes); }, [scopeKey]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const retry = async () => { if (!scopeKey) return; await retryFailedOutbox(scopeKey); await sync(); await load(); };
  return <Screen><AppHeader back title="Sync centre" subtitle={lastSyncedAt ? `Last completed ${new Date(lastSyncedAt).toLocaleString()}` : 'Not synced in this session'} />
    <View style={[styles.status, status === 'offline' && styles.warning]}>{status === 'offline' ? <CloudOff size={21} color={colors.warning} /> : status === 'error' ? <AlertTriangle size={21} color={colors.danger} /> : <CheckCircle2 size={21} color={colors.secondary} />}<View style={styles.copy}><Text style={styles.statusTitle}>{status === 'offline' ? 'Working offline' : status === 'error' ? 'Sync needs attention' : status === 'syncing' ? 'Synchronising safely' : 'Device data is ready'}</Text><Text style={styles.statusText}>{outbox.length} queued · {conflicts.length} conflicts</Text>{status === 'error' && error ? <Text style={styles.error}>{error}</Text> : null}</View><Pressable onPress={() => void sync()} hitSlop={10}><RefreshCw size={20} color={colors.primary} /></Pressable></View>
    <Text style={styles.section}>Queued work</Text>{outbox.length ? outbox.map((item) => <View key={item.id} style={styles.row}><View style={styles.copy}><Text style={styles.rowTitle}>{item.action.toUpperCase()} · {item.table.replaceAll('_', ' ')}</Text><Text style={styles.rowMeta}>{item.status} · {item.attempts} attempts</Text>{item.error ? <Text style={styles.error}>{item.error}</Text> : null}</View></View>) : <Text style={styles.empty}>Nothing is waiting to sync.</Text>}
    <Text style={styles.section}>Conflicts</Text>{conflicts.length ? conflicts.map((item) => <View key={item.id} style={styles.row}><AlertTriangle size={18} color={colors.danger} /><View style={styles.copy}><Text style={styles.rowTitle}>{item.table.replaceAll('_', ' ')}</Text><Text style={styles.rowMeta}>Server data changed first · review on web</Text></View></View>) : <Text style={styles.empty}>No unresolved conflicts.</Text>}
    {outbox.some((item) => item.status === 'failed') ? <Button label="Retry failed work" onPress={() => void retry()} /> : null}
  </Screen>;
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({ status: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, marginTop: 8, borderRadius: radius.md, backgroundColor: colors.secondarySoft }, warning: { backgroundColor: colors.warningSoft }, copy: { flex: 1 }, statusTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' }, statusText: { color: colors.inkMuted, fontSize: 11, marginTop: 3 }, section: { color: colors.ink, fontSize: 16, fontWeight: '800', marginTop: 22, marginBottom: 9 }, row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, marginBottom: 8, borderRadius: radius.md, backgroundColor: colors.surface }, rowTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' }, rowMeta: { color: colors.inkMuted, fontSize: 11, marginTop: 3 }, error: { color: colors.danger, fontSize: 11, marginTop: 4 }, empty: { color: colors.inkMuted, fontSize: 12, padding: 14, backgroundColor: colors.surface, borderRadius: radius.md } });
