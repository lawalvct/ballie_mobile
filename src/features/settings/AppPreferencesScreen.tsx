import { Bell, Moon, ShieldCheck, Smartphone, Sun } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { authenticateApp, canUseAppLock, isAppLockEnabled, setAppLockEnabled } from '@/security/app-lock';
import { sessionScopeKey } from '@/database/scope';
import { disablePushNotifications, enablePushNotifications } from '@/notifications/push';
import { useAuthStore } from '@/stores/auth-store';
import { isPushEnabled } from '@/sync/service';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemeStore, type AppThemeMode } from '@/theme/theme-store';
import { useThemedStyles } from '@/theme/use-theme';

export function AppPreferencesScreen() {
  const { colors, mode, styles } = useThemedStyles(createStyles);
  const setThemeMode = useThemeStore((state) => state.setMode);
  const [enabled, setEnabled] = useState(false); const [available, setAvailable] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false); const [notificationBusy, setNotificationBusy] = useState(false);
  const session = useAuthStore((state) => state.session); const scopeKey = session ? sessionScopeKey(session) : null;
  useEffect(() => { void Promise.all([isAppLockEnabled(), canUseAppLock()]).then(([value, capable]) => { setEnabled(value); setAvailable(capable); }); }, []);
  useEffect(() => { if (scopeKey) void isPushEnabled(scopeKey).then(setNotificationsEnabled); }, [scopeKey]);
  const toggle = async (next: boolean) => { if (next && !available) { Alert.alert('Device security unavailable', 'Set up a fingerprint, face unlock, or device PIN first.'); return; } if (next && !await authenticateApp()) return; await setAppLockEnabled(next); setEnabled(next); };
  const toggleNotifications = async (next: boolean) => { if (!session || !scopeKey) return; setNotificationBusy(true); try { if (next) await enablePushNotifications({ scopeKey, tenantSlug: session.tenant.slug }); else await disablePushNotifications({ scopeKey, tenantSlug: session.tenant.slug }); setNotificationsEnabled(next); } catch (error) { Alert.alert('Notification setting not changed', error instanceof Error ? error.message : 'Please try again.'); } finally { setNotificationBusy(false); } };
  const changeTheme = async (next: AppThemeMode) => { try { await setThemeMode(next); } catch { Alert.alert('Theme not saved', 'The theme changed for now, but could not be saved on this device.'); } };
  return <Screen><AppHeader back title="App preferences" subtitle="Appearance, security and device behaviour" />
    <View style={styles.themeCard}>
      <Text style={styles.themeTitle}>App appearance</Text>
      <Text style={styles.themeText}>Choose how Ballie looks on this device.</Text>
      <View accessibilityRole="radiogroup" style={styles.themeOptions}>
        {([{ value: 'light', label: 'Light', icon: Sun }, { value: 'dark', label: 'Dark', icon: Moon }] as const).map(({ value, label, icon: Icon }) => {
          const selected = mode === value;
          return <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => void changeTheme(value)} style={[styles.themeOption, selected && styles.themeOptionSelected]}><View style={[styles.themeIcon, selected && styles.themeIconSelected]}><Icon size={21} color={selected ? colors.primary : colors.inkMuted} /></View><Text style={[styles.themeLabel, selected && styles.themeLabelSelected]}>{label}</Text><View style={[styles.radio, selected && styles.radioSelected]}>{selected ? <View style={styles.radioDot} /> : null}</View></Pressable>;
        })}
      </View>
    </View>
    <View style={styles.card}><View style={styles.icon}><ShieldCheck size={21} color={colors.primary} /></View><View style={styles.copy}><Text style={styles.title}>Device app lock</Text><Text style={styles.text}>Require fingerprint, face, or device PIN after leaving the app.</Text></View><Switch value={enabled} disabled={!available && !enabled} onValueChange={(value) => void toggle(value)} trackColor={{ false: colors.border, true: colors.primarySoft }} thumbColor={enabled ? colors.primary : colors.white} /></View><View style={styles.card}><View style={styles.icon}><Bell size={21} color={colors.primary} /></View><View style={styles.copy}><Text style={styles.title}>Business notifications</Text><Text style={styles.text}>Receive authorised payment, order, due-invoice, stock, approval, and sync alerts.</Text></View><Switch value={notificationsEnabled} disabled={notificationBusy} onValueChange={(value) => void toggleNotifications(value)} trackColor={{ false: colors.border, true: colors.primarySoft }} thumbColor={notificationsEnabled ? colors.primary : colors.white} /></View><View style={styles.card}><View style={styles.icon}><Smartphone size={21} color={colors.primary} /></View><View style={styles.copy}><Text style={styles.title}>This device</Text><Text style={styles.text}>Encrypted offline data is isolated by signed-in user and company. Signing out revokes the server token.</Text></View></View></Screen>;
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({ themeCard: { padding: 16, marginTop: 12, borderRadius: radius.md, backgroundColor: colors.surface }, themeTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' }, themeText: { color: colors.inkMuted, fontSize: 11, marginTop: 4 }, themeOptions: { flexDirection: 'row', gap: 10, marginTop: 14 }, themeOption: { flex: 1, minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 9, padding: 11, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.canvas }, themeOptionSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft }, themeIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: colors.surface }, themeIconSelected: { backgroundColor: colors.surface }, themeLabel: { flex: 1, color: colors.inkMuted, fontSize: 13, fontWeight: '700' }, themeLabelSelected: { color: colors.primary }, radio: { width: 18, height: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.border, borderRadius: 9 }, radioSelected: { borderColor: colors.primary }, radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary }, card: { minHeight: 86, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, marginTop: 12, borderRadius: radius.md, backgroundColor: colors.surface }, icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft }, copy: { flex: 1 }, title: { color: colors.ink, fontSize: 14, fontWeight: '800' }, text: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 4 } });
