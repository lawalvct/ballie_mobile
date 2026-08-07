import { LockKeyhole } from 'lucide-react-native';
import type { PropsWithChildren } from 'react';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';

import { authenticateApp, isAppLockEnabled, subscribeAppLock } from '@/security/app-lock';
import { useAuthStore } from '@/stores/auth-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

export function AppLockGate({ children }: PropsWithChildren) {
  const { colors, styles } = useThemedStyles(createStyles);
  const status = useAuthStore((state) => state.status);
  const company = useAuthStore((state) => state.session?.tenant.name);
  const [enabled, setEnabled] = useState(false); const [locked, setLocked] = useState(false); const [checking, setChecking] = useState(true);
  useEffect(() => {
    void isAppLockEnabled().then((value) => {
      setEnabled(value);
      setLocked(value && status === 'signed-in');
      setChecking(false);
    });
    return subscribeAppLock((value) => {
      setEnabled(value);
      setLocked(value && status === 'signed-in');
    });
  }, [status]);
  useEffect(() => { const subscription = AppState.addEventListener('change', (next) => { if (enabled && status === 'signed-in' && next !== 'active') setLocked(true); }); return () => subscription.remove(); }, [enabled, status]);
  if (checking || !locked || status !== 'signed-in') return children;
  return <View style={styles.screen}><View style={styles.icon}><LockKeyhole size={31} color={colors.primary} /></View><Text style={styles.title}>Company data locked</Text><Text style={styles.text}>Unlock {company ?? 'your company'} with your device security.</Text><Pressable onPress={() => void authenticateApp().then((success) => { if (success) setLocked(false); })} style={styles.button}><Text style={styles.buttonText}>Unlock</Text></Pressable></View>;
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({ screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: colors.canvas }, icon: { width: 68, height: 68, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft }, title: { color: colors.ink, fontSize: 21, fontWeight: '800', marginTop: 18 }, text: { color: colors.inkMuted, fontSize: 13, textAlign: 'center', marginTop: 7 }, button: { minWidth: 170, minHeight: 52, alignItems: 'center', justifyContent: 'center', marginTop: 22, borderRadius: radius.md, backgroundColor: colors.primary }, buttonText: { color: colors.white, fontWeight: '800' } });
