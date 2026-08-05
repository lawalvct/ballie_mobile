import { LinearGradient } from 'expo-linear-gradient';
import { ArrowDownLeft, ArrowUpRight, Bell, Package, ReceiptText, Users, WalletCards } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SyncPill } from '@/components/sync/SyncPill';
import { Screen } from '@/components/ui/Screen';
import { useAuthStore } from '@/stores/auth-store';
import { colors, radius, shadow } from '@/theme/tokens';

const overview = [
  { label: 'Invoices', icon: ReceiptText, color: '#6D3BF5', soft: '#F2EDFF' },
  { label: 'Customers', icon: Users, color: '#E24A90', soft: '#FFF0F7' },
  { label: 'Products', icon: Package, color: '#E8891C', soft: '#FFF6E9' },
  { label: 'Cash & bank', icon: WalletCards, color: '#13A67A', soft: '#E8FAF4' },
] as const;

export function HomeScreen() {
  const session = useAuthStore((state) => state.session);
  const firstName = session?.user.name.split(' ')[0] ?? 'there';

  return (
    <Screen>
      <View style={styles.header}>
        <View><Text style={styles.eyebrow}>{session?.tenant.name ?? 'Your workspace'}</Text><Text style={styles.greeting}>Good day, {firstName}</Text></View>
        <Pressable accessibilityLabel="Notifications" style={styles.notification}><Bell size={21} color={colors.ink} /></Pressable>
      </View>
      <SyncPill />

      <LinearGradient colors={['#6D3BF5', '#4C26C8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.balanceCard}>
        <Text style={styles.balanceLabel}>Cash balance</Text>
        <Text style={styles.balance}>—</Text>
        <Text style={styles.balanceHint}>Your live balance will appear after account data syncs.</Text>
        <View style={styles.balanceActions}>
          <View style={styles.balanceAction}><View style={styles.actionIcon}><ArrowDownLeft size={17} color={colors.primary} /></View><Text style={styles.actionText}>Money in</Text></View>
          <View style={styles.divider} />
          <View style={styles.balanceAction}><View style={styles.actionIcon}><ArrowUpRight size={17} color={colors.primary} /></View><Text style={styles.actionText}>Money out</Text></View>
        </View>
      </LinearGradient>

      <Text style={styles.sectionTitle}>Business overview</Text>
      <View style={styles.grid}>
        {overview.map(({ label, icon: Icon, color, soft }) => (
          <View key={label} style={styles.metricCard}>
            <View style={[styles.metricIcon, { backgroundColor: soft }]}><Icon size={20} color={color} /></View>
            <Text style={styles.metricValue}>—</Text><Text style={styles.metricLabel}>{label}</Text>
          </View>
        ))}
      </View>

      <View style={styles.sectionRow}><Text style={styles.sectionTitle}>Recent activity</Text><Text style={styles.viewAll}>View all</Text></View>
      <View style={styles.emptyCard}><View style={styles.emptyIcon}><ReceiptText size={25} color={colors.primary} /></View><Text style={styles.emptyTitle}>A clean start</Text><Text style={styles.emptyText}>Your latest sales, expenses and payments will appear here.</Text></View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { marginTop: 10, marginBottom: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { color: colors.inkMuted, fontSize: 12, fontWeight: '600', marginBottom: 4 }, greeting: { color: colors.ink, fontSize: 24, fontWeight: '800' },
  notification: { width: 44, height: 44, borderRadius: 15, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', ...shadow.card },
  balanceCard: { marginTop: 18, borderRadius: radius.lg, padding: 22, overflow: 'hidden' }, balanceLabel: { color: '#DCD0FF', fontSize: 13, fontWeight: '600' },
  balance: { color: colors.white, fontSize: 34, fontWeight: '800', marginTop: 8 }, balanceHint: { color: '#DCD0FF', fontSize: 12, lineHeight: 18, marginTop: 5, maxWidth: 260 },
  balanceActions: { marginTop: 22, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.95)', flexDirection: 'row', alignItems: 'center', padding: 12 },
  balanceAction: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, actionIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: colors.ink, fontWeight: '700', fontSize: 13 }, divider: { height: 28, width: 1, backgroundColor: colors.border },
  sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '800', marginTop: 26, marginBottom: 14 }, grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 },
  metricCard: { width: '48%', backgroundColor: colors.surface, borderRadius: radius.md, padding: 16, ...shadow.card }, metricIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  metricValue: { color: colors.ink, fontSize: 22, fontWeight: '800', marginTop: 14 }, metricLabel: { color: colors.inkMuted, fontSize: 12, marginTop: 3 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, viewAll: { color: colors.primary, fontWeight: '700', fontSize: 13, marginTop: 13 },
  emptyCard: { backgroundColor: colors.surface, borderRadius: radius.md, alignItems: 'center', padding: 24, ...shadow.card }, emptyIcon: { width: 52, height: 52, borderRadius: 17, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: colors.ink, fontSize: 16, fontWeight: '800', marginTop: 13 }, emptyText: { color: colors.inkMuted, fontSize: 13, textAlign: 'center', lineHeight: 19, marginTop: 5 },
});
