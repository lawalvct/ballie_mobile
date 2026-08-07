import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { fetchReport, type ReportManifestEntry, type ReportSnapshot, type ReportsManifest } from '@/api/reports';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { loadMeta, saveMeta } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { useAuthStore } from '@/stores/auth-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

function display(value: unknown): string {
  if (value == null) return '—';
  if (typeof value === 'number') return value.toLocaleString();
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string') return value;
  const json = JSON.stringify(value);
  return json.length > 350 ? `${json.slice(0, 347)}…` : json;
}

export function ReportDetailScreen() {
  const { styles } = useThemedStyles(createStyles);
  const { key = '' } = useLocalSearchParams<{ key: string }>();
  const session = useAuthStore((state) => state.session);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const [entry, setEntry] = useState<ReportManifestEntry | null>(null);
  const [snapshot, setSnapshot] = useState<ReportSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => { if (!scopeKey) return; void Promise.all([loadMeta<ReportsManifest>(scopeKey, 'reports.manifest'), loadMeta<ReportSnapshot>(scopeKey, `report.${key}`)]).then(([manifest, cached]) => { setEntry(manifest?.reports.find((report) => report.key === key) ?? cached?.entry ?? null); setSnapshot(cached); }); }, [key, scopeKey]);
  const refresh = async () => { if (!scopeKey || !entry) return; setLoading(true); try { const fresh = await fetchReport(entry); setSnapshot(fresh); await saveMeta(scopeKey, `report.${key}`, fresh); } finally { setLoading(false); } };
  const rows: [string, unknown][] = snapshot?.data && typeof snapshot.data === 'object'
    ? Object.entries(snapshot.data as Record<string, unknown>)
    : [['result', snapshot?.data]];
  return <Screen><AppHeader back title={entry?.description ?? 'Report'} subtitle={snapshot ? `Snapshot ${new Date(snapshot.cachedAt).toLocaleString()}` : 'Not cached'} />
    <View style={styles.notice}><Text style={styles.noticeText}>This is a read-only snapshot. Always refresh before making a financial decision.</Text></View>
    {snapshot ? rows.map(([label, value]) => <View key={label} style={styles.row}><Text style={styles.label}>{label.replaceAll('_', ' ')}</Text><Text selectable style={styles.value}>{display(value)}</Text></View>) : <View style={styles.empty}><Text style={styles.emptyText}>Connect to generate and cache this report.</Text></View>}
    <Button label={snapshot ? 'Refresh snapshot' : 'Load report'} loading={loading} disabled={!entry} onPress={() => void refresh()} />
  </Screen>;
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({ notice: { padding: 12, marginVertical: 10, borderRadius: radius.md, backgroundColor: colors.warningSoft }, noticeText: { color: colors.warningInk, fontSize: 12, lineHeight: 18 }, row: { padding: 14, marginBottom: 8, borderRadius: radius.md, backgroundColor: colors.surface }, label: { color: colors.inkMuted, fontSize: 11, fontWeight: '800', textTransform: 'capitalize' }, value: { color: colors.ink, fontSize: 13, lineHeight: 19, marginTop: 5 }, empty: { padding: 30, alignItems: 'center' }, emptyText: { color: colors.inkMuted, fontSize: 13 } });
