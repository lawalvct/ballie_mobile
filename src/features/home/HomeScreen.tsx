import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, ChevronRight, Package, ReceiptText, RefreshCw, Users, WalletCards, WifiOff } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { SyncPill } from '@/components/sync/SyncPill';
import { ConnectedCompanyLogo } from '@/components/company/ConnectedCompanyLogo';
import { Screen } from '@/components/ui/Screen';
import { useDashboardSnapshot } from '@/features/dashboard/use-dashboard';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { listRecords } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';

export function HomeScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const syncCounts = useSyncStore((state) => state.counts);
  const [lowStockCount, setLowStockCount] = useState(0);
  const { snapshot, loading, refreshing, error, refresh } = useDashboardSnapshot();
  const firstName = session?.user.name.split(' ')[0] ?? 'there';
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';
  const formatCurrency = (value?: number) => value == null ? '—' : `${currency}${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const overview = [
    { label: 'Invoices', icon: ReceiptText, color: colors.primary, soft: colors.primarySoft },
    { label: 'Customers', icon: Users, color: colors.pink, soft: colors.pinkSoft },
    { label: 'Products', icon: Package, color: colors.orange, soft: colors.orangeSoft },
    { label: 'Cash & bank', icon: WalletCards, color: colors.secondary, soft: colors.secondarySoft },
  ] as const;
  const metrics = [
    { ...overview[0], value: snapshot?.summary.total_sales_count ?? '—', href: '/documents/invoices' as const },
    { ...overview[1], value: snapshot?.summary.total_customers ?? '—', href: { pathname: '/entities/[kind]' as const, params: { kind: 'customers' } } },
    { ...overview[2], value: snapshot?.summary.total_products ?? '—', href: { pathname: '/entities/[kind]' as const, params: { kind: 'products' } } },
    { ...overview[3], value: formatCurrency(snapshot?.balances.cash_balance), href: '/(tabs)/accounting' as const },
  ];
  useEffect(() => {
    if (!session) return;
    const scopeKey = sessionScopeKey(session);
    void listRecords(scopeKey, 'products', '', 10_000).then((products) => setLowStockCount(products.filter((product) => product.data.maintain_stock !== false && Number(product.data.current_stock ?? 0) <= Number(product.data.reorder_level ?? product.data.minimum_stock_level ?? 0)).length));
  }, [session]);

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} colors={[colors.primary]} />}>
      <View style={styles.header}>
        <View style={styles.headerCopy}><Text style={styles.eyebrow}>{session?.tenant.name ?? 'Your company'}</Text><Text style={styles.greeting}>Good day, {firstName}</Text></View>
        <ConnectedCompanyLogo size={46} radius={15} style={styles.tenantLogo} />
      </View>
      <SyncPill />

      {loading && !snapshot ? (
        <View style={styles.dashboardStatus}>
          <ActivityIndicator color={colors.primary} />
          <View style={styles.dashboardStatusCopy}>
            <Text style={styles.dashboardStatusTitle}>Connecting to your dashboard</Text>
            <Text style={styles.dashboardStatusText}>Loading the latest figures from Ballie.</Text>
          </View>
        </View>
      ) : null}

      {error ? (
        <View style={[styles.dashboardStatus, styles.dashboardError]}>
          <View style={styles.dashboardErrorIcon}><WifiOff size={19} color={colors.danger} /></View>
          <View style={styles.dashboardStatusCopy}>
            <Text style={styles.dashboardStatusTitle}>{snapshot ? 'Showing saved dashboard data' : 'Dashboard could not connect'}</Text>
            <Text style={styles.dashboardStatusText}>{error}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Retry dashboard connection" onPress={() => void refresh()} style={styles.retryButton}>
            <RefreshCw size={18} color={colors.primary} />
          </Pressable>
        </View>
      ) : null}

      <LinearGradient colors={['#6D3BF5', '#4C26C8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.balanceCard}>
        <Text style={styles.balanceLabel}>Cash balance</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={styles.balance}>{formatCurrency(snapshot?.balances.cash_balance)}</Text>
        <Text style={styles.balanceHint}>{snapshot ? `Snapshot updated ${new Date(snapshot.generatedAt).toLocaleString()}` : 'Connect once to cache your latest business summary.'}</Text>
        <View style={styles.balanceActions}>
          <Pressable onPress={() => router.push('/documents/invoices' as Href)} style={styles.balanceAction}><View style={styles.actionIcon}><ArrowDownLeft size={17} color={colors.primary} /></View><Text style={styles.actionText}>Receivables</Text></Pressable>
          <View style={styles.divider} />
          <Pressable onPress={() => router.push('/(tabs)/accounting')} style={styles.balanceAction}><View style={styles.actionIcon}><ArrowUpRight size={17} color={colors.primary} /></View><Text style={styles.actionText}>Payables</Text></Pressable>
        </View>
      </LinearGradient>

      <Text style={styles.sectionTitle}>Business overview</Text>
      <View style={styles.grid}>
        {metrics.map(({ label, icon: Icon, color, soft, value, href }) => (
          <Pressable key={label} style={styles.metricCard} onPress={() => router.push(href as Href)}>
            <View style={[styles.metricIcon, { backgroundColor: soft }]}><Icon size={20} color={color} /></View>
            <Text numberOfLines={1} adjustsFontSizeToFit style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {lowStockCount || syncCounts.failed || syncCounts.conflicts ? <><Text style={styles.sectionTitle}>Needs attention</Text><View style={styles.alerts}>{lowStockCount ? <Pressable onPress={() => router.push('/entities/products' as Href)} style={styles.alert}><View style={styles.alertIcon}><Package size={19} color={colors.warning} /></View><View style={styles.alertCopy}><Text style={styles.alertTitle}>Low stock</Text><Text style={styles.alertText}>{lowStockCount} product{lowStockCount === 1 ? '' : 's'} at or below reorder level</Text></View></Pressable> : null}{syncCounts.failed || syncCounts.conflicts ? <Pressable onPress={() => router.push('/sync-center')} style={styles.alert}><View style={[styles.alertIcon, styles.alertIconDanger]}><AlertTriangle size={19} color={colors.danger} /></View><View style={styles.alertCopy}><Text style={styles.alertTitle}>Sync review</Text><Text style={styles.alertText}>{syncCounts.failed} failed · {syncCounts.conflicts} conflict{syncCounts.conflicts === 1 ? '' : 's'}</Text></View></Pressable> : null}</View></> : null}

      <View style={styles.sectionRow}><Text style={styles.sectionTitle}>Recent activity</Text><Pressable onPress={() => router.push('/(tabs)/accounting')}><Text style={styles.viewAll}>View all</Text></Pressable></View>
      {snapshot?.transactions?.length ? (
        <View style={styles.transactionList}>
          {snapshot.transactions.map((transaction) => (
            <Pressable key={transaction.id} onPress={() => router.push('/(tabs)/accounting')} style={styles.transactionRow}>
              <View style={styles.transactionIcon}><ReceiptText size={19} color={colors.primary} /></View>
              <View style={styles.transactionCopy}>
                <Text numberOfLines={1} style={styles.transactionTitle}>{transaction.type} · {transaction.number}</Text>
                <Text numberOfLines={1} style={styles.transactionMeta}>{transaction.date ? new Date(transaction.date).toLocaleDateString() : 'No date'}{transaction.narration ? ` · ${transaction.narration}` : ''}</Text>
              </View>
              <Text numberOfLines={1} style={styles.transactionAmount}>{formatCurrency(transaction.amount)}</Text>
              <ChevronRight size={17} color={colors.inkMuted} />
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={styles.emptyCard}><View style={styles.emptyIcon}><ReceiptText size={25} color={colors.primary} /></View><Text style={styles.emptyTitle}>No recent activity</Text><Text style={styles.emptyText}>Your latest posted transactions will appear here after they reach the backend.</Text></View>
      )}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  header: { marginTop: 10, marginBottom: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, headerCopy: { flex: 1 },
  eyebrow: { color: colors.inkMuted, fontSize: 12, fontWeight: '600', marginBottom: 4 }, greeting: { color: colors.ink, fontSize: 24, fontWeight: '800' },
  tenantLogo: { ...shadow.card },
  dashboardStatus: { marginTop: 14, minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  dashboardError: { borderColor: colors.dangerSoft }, dashboardErrorIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.dangerSoft },
  dashboardStatusCopy: { flex: 1 }, dashboardStatusTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' }, dashboardStatusText: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 3 },
  retryButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.primarySoft },
  balanceCard: { marginTop: 18, borderRadius: radius.lg, padding: 22, overflow: 'hidden' }, balanceLabel: { color: '#DCD0FF', fontSize: 13, fontWeight: '600' },
  balance: { color: colors.white, fontSize: 34, fontWeight: '800', marginTop: 8 }, balanceHint: { color: '#DCD0FF', fontSize: 12, lineHeight: 18, marginTop: 5, maxWidth: 280 },
  balanceActions: { marginTop: 22, borderRadius: radius.md, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', padding: 12 },
  balanceAction: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, actionIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: colors.ink, fontWeight: '700', fontSize: 13 }, divider: { height: 28, width: 1, backgroundColor: colors.border },
  sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '800', marginTop: 26, marginBottom: 14 }, grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 },
  metricCard: { width: '48%', backgroundColor: colors.surface, borderRadius: radius.md, padding: 16, ...shadow.card }, metricIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  metricValue: { color: colors.ink, fontSize: 22, fontWeight: '800', marginTop: 14 }, metricLabel: { color: colors.inkMuted, fontSize: 12, marginTop: 3 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, viewAll: { color: colors.primary, fontWeight: '700', fontSize: 13, marginTop: 13 },
  transactionList: { overflow: 'hidden', borderRadius: radius.md, backgroundColor: colors.surface, ...shadow.card },
  transactionRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 13, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  transactionIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.primarySoft }, transactionCopy: { flex: 1, minWidth: 0 },
  transactionTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' }, transactionMeta: { color: colors.inkMuted, fontSize: 11, marginTop: 4 }, transactionAmount: { maxWidth: 105, color: colors.ink, fontSize: 12, fontWeight: '800' },
  emptyCard: { backgroundColor: colors.surface, borderRadius: radius.md, alignItems: 'center', padding: 24, ...shadow.card }, emptyIcon: { width: 52, height: 52, borderRadius: 17, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: colors.ink, fontSize: 16, fontWeight: '800', marginTop: 13 }, emptyText: { color: colors.inkMuted, fontSize: 13, textAlign: 'center', lineHeight: 19, marginTop: 5 },
  alerts: { gap: 9 }, alert: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, borderRadius: radius.md, backgroundColor: colors.surface }, alertIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.warningSoft }, alertIconDanger: { backgroundColor: colors.dangerSoft }, alertCopy: { flex: 1 }, alertTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' }, alertText: { color: colors.inkMuted, fontSize: 11, marginTop: 3 },
});
