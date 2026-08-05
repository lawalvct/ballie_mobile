import { Building2, ChevronRight, LogOut, Package, Settings, Users } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/ui/Screen';
import { useAuthStore } from '@/stores/auth-store';
import { colors, radius, shadow } from '@/theme/tokens';

const items = [
  { label: 'Customers & vendors', icon: Users }, { label: 'Inventory', icon: Package },
  { label: 'Company settings', icon: Building2 }, { label: 'App preferences', icon: Settings },
] as const;

export function MoreScreen() {
  const session = useAuthStore((state) => state.session);
  const signOut = useAuthStore((state) => state.signOut);
  return (
    <Screen>
      <Text style={styles.title}>More</Text><Text style={styles.subtitle}>Workspace tools and preferences</Text>
      <View style={styles.profile}><View style={styles.avatar}><Text style={styles.initial}>{session?.user.name.charAt(0).toUpperCase() ?? 'B'}</Text></View><View><Text style={styles.name}>{session?.user.name}</Text><Text style={styles.email}>{session?.user.email}</Text></View></View>
      <View style={styles.list}>{items.map(({ label, icon: Icon }) => <View key={label} style={styles.row}><View style={styles.rowIcon}><Icon size={19} color={colors.primary} /></View><Text style={styles.rowLabel}>{label}</Text><ChevronRight size={18} color={colors.inkMuted} /></View>)}</View>
      <Pressable onPress={() => void signOut()} style={styles.signOut}><LogOut size={19} color={colors.danger} /><Text style={styles.signOutText}>Sign out</Text></Pressable>
      <Text style={styles.version}>Ballie Mobile 0.1.0</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.ink, fontSize: 27, fontWeight: '800', marginTop: 16 }, subtitle: { color: colors.inkMuted, fontSize: 14, marginTop: 5 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: colors.surface, borderRadius: radius.lg, padding: 18, marginTop: 24, ...shadow.card },
  avatar: { width: 50, height: 50, borderRadius: 17, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }, initial: { color: colors.white, fontWeight: '800', fontSize: 21 },
  name: { color: colors.ink, fontSize: 16, fontWeight: '800' }, email: { color: colors.inkMuted, fontSize: 12, marginTop: 4 }, list: { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: 16, marginTop: 18, ...shadow.card },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }, rowIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }, rowLabel: { flex: 1, marginLeft: 12, color: colors.ink, fontWeight: '600' },
  signOut: { flexDirection: 'row', minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 9, backgroundColor: colors.dangerSoft, borderRadius: radius.md, marginTop: 20 }, signOutText: { color: colors.danger, fontWeight: '700' }, version: { color: colors.inkMuted, fontSize: 11, textAlign: 'center', marginTop: 18 },
});
