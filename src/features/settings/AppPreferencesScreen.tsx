import { Bell, ShieldCheck, Smartphone } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Switch, Text, View } from 'react-native';

import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { authenticateApp, canUseAppLock, isAppLockEnabled, setAppLockEnabled } from '@/security/app-lock';
import { sessionScopeKey } from '@/database/scope';
import { disablePushNotifications, enablePushNotifications } from '@/notifications/push';
import { useAuthStore } from '@/stores/auth-store';
import { isPushEnabled } from '@/sync/service';
import { colors, radius } from '@/theme/tokens';

export function AppPreferencesScreen() {
  const [enabled, setEnabled] = useState(false); const [available, setAvailable] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false); const [notificationBusy, setNotificationBusy] = useState(false);
  const session = useAuthStore((state) => state.session); const scopeKey = session ? sessionScopeKey(session) : null;
  useEffect(() => { void Promise.all([isAppLockEnabled(), canUseAppLock()]).then(([value, capable]) => { setEnabled(value); setAvailable(capable); }); }, []);
  useEffect(() => { if (scopeKey) void isPushEnabled(scopeKey).then(setNotificationsEnabled); }, [scopeKey]);
  const toggle = async (next: boolean) => { if (next && !available) { Alert.alert('Device security unavailable', 'Set up a fingerprint, face unlock, or device PIN first.'); return; } if (next && !await authenticateApp()) return; await setAppLockEnabled(next); setEnabled(next); };
  const toggleNotifications = async (next: boolean) => { if (!session || !scopeKey) return; setNotificationBusy(true); try { if (next) await enablePushNotifications({ scopeKey, tenantSlug: session.tenant.slug }); else await disablePushNotifications({ scopeKey, tenantSlug: session.tenant.slug }); setNotificationsEnabled(next); } catch (error) { Alert.alert('Notification setting not changed', error instanceof Error ? error.message : 'Please try again.'); } finally { setNotificationBusy(false); } };
  return <Screen><AppHeader back title="App preferences" subtitle="Security and device behaviour" /><View style={styles.card}><View style={styles.icon}><ShieldCheck size={21} color={colors.primary} /></View><View style={styles.copy}><Text style={styles.title}>Device app lock</Text><Text style={styles.text}>Require fingerprint, face, or device PIN after leaving the app.</Text></View><Switch value={enabled} disabled={!available && !enabled} onValueChange={(value) => void toggle(value)} trackColor={{ false: colors.border, true: '#BFAEFF' }} thumbColor={enabled ? colors.primary : '#FFFFFF'} /></View><View style={styles.card}><View style={styles.icon}><Bell size={21} color={colors.primary} /></View><View style={styles.copy}><Text style={styles.title}>Business notifications</Text><Text style={styles.text}>Receive authorised payment, order, due-invoice, stock, approval, and sync alerts.</Text></View><Switch value={notificationsEnabled} disabled={notificationBusy} onValueChange={(value) => void toggleNotifications(value)} trackColor={{ false: colors.border, true: '#BFAEFF' }} thumbColor={notificationsEnabled ? colors.primary : '#FFFFFF'} /></View><View style={styles.card}><View style={styles.icon}><Smartphone size={21} color={colors.primary} /></View><View style={styles.copy}><Text style={styles.title}>This device</Text><Text style={styles.text}>Encrypted offline data is isolated by signed-in user and company. Signing out revokes the server token.</Text></View></View></Screen>;
}

const styles = StyleSheet.create({ card: { minHeight: 86, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, marginTop: 12, borderRadius: radius.md, backgroundColor: colors.surface }, icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft }, copy: { flex: 1 }, title: { color: colors.ink, fontSize: 14, fontWeight: '800' }, text: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 4 } });
