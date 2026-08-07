import { router } from 'expo-router';
import { Clock3, LogIn, LogOut, ScanLine } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { clockIn, clockOut, fetchTodayAttendance, type TodayAttendance } from '@/api/attendance';
import { getApiErrorMessage } from '@/api/client';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { Screen } from '@/components/ui/Screen';
import { loadMeta, saveMeta } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { useAuthStore } from '@/stores/auth-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

function time(value?: string | null): string { return value ? new Date(value.replace(' ', 'T')).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'; }

export function AttendanceScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const [today, setToday] = useState<TodayAttendance | null>(null); const [notes, setNotes] = useState(''); const [loading, setLoading] = useState(false); const [error, setError] = useState<string | null>(null);
  const refresh = async () => { if (!session || !scopeKey) return; try { const fresh = await fetchTodayAttendance(session.tenant.slug); setToday(fresh); setError(null); await saveMeta(scopeKey, 'attendance.today', fresh); } catch (caught) { setError(getApiErrorMessage(caught)); } };
  useEffect(() => {
    if (!scopeKey) return;
    void loadMeta<TodayAttendance>(scopeKey, 'attendance.today').then(setToday);
    if (!session) return;
    void fetchTodayAttendance(session.tenant.slug).then(async (fresh) => {
      setToday(fresh); setError(null); await saveMeta(scopeKey, 'attendance.today', fresh);
    }).catch((caught) => setError(getApiErrorMessage(caught)));
  }, [scopeKey, session]);
  const action = async (type: 'in' | 'out') => { if (!session) return; setLoading(true); try { const result = type === 'in' ? await clockIn(session.tenant.slug, notes) : await clockOut(session.tenant.slug, notes); Alert.alert('Attendance', result.message); setNotes(''); await refresh(); } catch (caught) { Alert.alert('Attendance', getApiErrorMessage(caught)); } finally { setLoading(false); } };
  const attendance = today?.attendance; const clockedIn = Boolean(attendance?.clock_in); const clockedOut = Boolean(attendance?.clock_out);
  return <Screen><AppHeader back title="Attendance" subtitle={today?.employee.name ?? 'Your workday'} />
    <View style={styles.offline}><Text style={styles.offlineText}>Clock actions require internet and are always linked to your own employee profile.</Text></View>
    {error ? <Text style={styles.error}>{error}</Text> : null}
    <View style={styles.hero}><View style={styles.clockIcon}><Clock3 size={28} color={colors.primary} /></View><Text style={styles.date}>{today?.date ? new Date(`${today.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) : 'Today'}</Text><Text style={styles.status}>{attendance?.status?.replaceAll('_', ' ') ?? 'Not clocked in'}</Text></View>
    <View style={styles.grid}><View style={styles.card}><LogIn size={20} color={colors.secondary} /><Text style={styles.label}>Clock in</Text><Text style={styles.value}>{time(attendance?.clock_in)}</Text></View><View style={styles.card}><LogOut size={20} color={colors.warning} /><Text style={styles.label}>Clock out</Text><Text style={styles.value}>{time(attendance?.clock_out)}</Text></View></View>
    <FormField label="Optional note" value={notes} onChangeText={setNotes} multiline placeholder="Add a note for today" />
    {!clockedIn ? <Button label="Clock in now" loading={loading} onPress={() => void action('in')} /> : !clockedOut ? <Button label="Clock out now" loading={loading} onPress={() => void action('out')} /> : <View style={styles.done}><Text style={styles.doneText}>Your workday is complete.</Text></View>}
    {!clockedOut ? <View style={styles.qrAction}><ScanLine size={18} color={colors.primary} /><View style={styles.qrCopy}><Text style={styles.qrTitle}>Workplace QR</Text><Text style={styles.qrText}>Scan today&apos;s secure QR code while online.</Text></View><Button label="Scan" variant="secondary" onPress={() => router.push('/attendance-qr')} style={styles.qrButton} /></View> : null}
    {today?.cachedAt ? <Text style={styles.cached}>Last checked {new Date(today.cachedAt).toLocaleString()}</Text> : null}
  </Screen>;
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({ offline: { padding: 12, marginVertical: 10, borderRadius: radius.md, backgroundColor: colors.warningSoft }, offlineText: { color: colors.warningInk, fontSize: 12, lineHeight: 18 }, error: { color: colors.danger, fontSize: 12, marginBottom: 8 }, hero: { alignItems: 'center', padding: 24, borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card }, clockIcon: { width: 58, height: 58, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft }, date: { color: colors.ink, fontSize: 17, fontWeight: '800', marginTop: 13 }, status: { color: colors.inkMuted, fontSize: 12, textTransform: 'capitalize', marginTop: 4 }, grid: { flexDirection: 'row', gap: 12, marginVertical: 16 }, card: { flex: 1, padding: 16, borderRadius: radius.md, backgroundColor: colors.surface }, label: { color: colors.inkMuted, fontSize: 11, marginTop: 9 }, value: { color: colors.ink, fontSize: 20, fontWeight: '800', marginTop: 4 }, done: { alignItems: 'center', padding: 16, borderRadius: radius.md, backgroundColor: colors.secondarySoft }, doneText: { color: colors.secondary, fontWeight: '800' }, qrAction: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginTop: 12, borderRadius: radius.md, backgroundColor: colors.surface }, qrCopy: { flex: 1 }, qrTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' }, qrText: { color: colors.inkMuted, fontSize: 10, marginTop: 3 }, qrButton: { minHeight: 42, paddingHorizontal: 14 }, cached: { color: colors.inkMuted, fontSize: 10, textAlign: 'center', marginTop: 12 } });
