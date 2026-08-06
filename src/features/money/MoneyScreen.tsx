import { Building2, FileBarChart, ReceiptText, WalletCards } from 'lucide-react-native';
import type { Href } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/ui/Screen';
import { useDashboardSnapshot } from '@/features/dashboard/use-dashboard';
import { ActionGrid, type ActionItem } from '@/features/shared/ActionGrid';
import { useSyncStore } from '@/stores/sync-store';
import { colors, radius } from '@/theme/tokens';

export function MoneyScreen() {
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const { snapshot } = useDashboardSnapshot();
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';
  const format = (value?: number) => value == null ? '—' : `${currency}${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const items: ActionItem[] = [
    { label: 'Invoices', caption: 'Sales documents and balances', icon: ReceiptText, href: '/documents/invoices' as Href },
    { label: 'Accounts', caption: 'Cached ledger account reference', icon: Building2, href: '/records/ledger_accounts' as Href },
    { label: 'Reports', caption: 'Timestamped business snapshots', icon: FileBarChart, href: '/reports' as Href },
    { label: 'Sync centre', caption: 'Pending work and conflicts', icon: WalletCards, href: '/sync-center' as Href },
  ];
  return (
    <Screen>
      <Text style={styles.title}>Money</Text><Text style={styles.subtitle}>A clear, cached view of business cash</Text>
      <View style={styles.grid}>
        <View style={styles.card}><Text style={styles.label}>Cash</Text><Text style={styles.value}>{format(snapshot?.balances.cash_balance)}</Text></View>
        <View style={styles.card}><Text style={styles.label}>Receivables</Text><Text style={styles.value}>{format(snapshot?.balances.receivables)}</Text></View>
        <View style={styles.card}><Text style={styles.label}>Payables</Text><Text style={styles.value}>{format(snapshot?.balances.payables)}</Text></View>
        <View style={styles.card}><Text style={styles.label}>Net profit</Text><Text style={styles.value}>{format(snapshot?.summary.net_profit)}</Text></View>
      </View>
      <ActionGrid items={items} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.ink, fontSize: 27, fontWeight: '800', marginTop: 16 }, subtitle: { color: colors.inkMuted, fontSize: 14, marginTop: 5, marginBottom: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, marginBottom: 22 },
  card: { width: '48%', padding: 15, borderRadius: radius.md, backgroundColor: colors.surface }, label: { color: colors.inkMuted, fontSize: 11, fontWeight: '700' }, value: { color: colors.ink, fontSize: 17, fontWeight: '800', marginTop: 7 },
});
