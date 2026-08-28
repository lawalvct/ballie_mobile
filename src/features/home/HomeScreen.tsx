import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, type Href } from 'expo-router';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  FilePenLine,
  Package,
  ReceiptText,
  RefreshCw,
  Sparkles,
  Users,
  WalletCards,
  WifiOff,
} from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { SyncPill } from '@/components/sync/SyncPill';
import { ConnectedCompanyLogo } from '@/components/company/ConnectedCompanyLogo';
import { Screen } from '@/components/ui/Screen';
import { listRecords } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { useDashboardSnapshot } from '@/features/dashboard/use-dashboard';
import {
  listInvoiceDrafts,
  type InvoiceDraft,
} from '@/features/documents/invoice-draft-repository';
import {
  countLowStockProducts,
  homeInvoiceDraftDetails,
  homeQuickActionKeys,
} from '@/features/home/home-content';
import { MonthlyRevenueChartCard } from '@/features/home/MonthlyRevenueChartCard';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

export function HomeScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const syncCounts = useSyncStore((state) => state.counts);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [latestInvoiceDraft, setLatestInvoiceDraft] = useState<InvoiceDraft | null>(null);
  const { snapshot, loading, refreshing, error, refresh } = useDashboardSnapshot();
  const firstName = session?.user.name.split(' ')[0] ?? 'there';
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';
  const formatCurrency = (value?: number) =>
    value == null
      ? '—'
      : `${currency}${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const pullable = new Set(bootstrap?.sync.pullable_tables ?? []);
  const actionKeys = homeQuickActionKeys({
    sessionRole: session?.user.role,
    bootstrapRole: bootstrap?.user.role,
    permissions: bootstrap?.permissions,
    pushableTables: bootstrap?.sync.pushable_tables,
  });
  const quickActions = {
    sale: {
      label: 'New sale',
      caption: 'Invoice',
      icon: ReceiptText,
      color: colors.primary,
      soft: colors.primarySoft,
      href: {
        pathname: '/documents/[kind]/edit',
        params: { kind: 'invoices', voucherTypeCode: 'SV' },
      } as Href,
    },
    receipt: {
      label: 'Receive money',
      caption: 'Receipt',
      icon: ArrowDownLeft,
      color: colors.secondary,
      soft: colors.secondarySoft,
      href: {
        pathname: '/accounting/vouchers/create',
        params: { workflow: 'receipt' },
      } as Href,
    },
    payment: {
      label: 'Pay money',
      caption: 'Payment',
      icon: ArrowUpRight,
      color: colors.orange,
      soft: colors.orangeSoft,
      href: {
        pathname: '/accounting/vouchers/create',
        params: { workflow: 'payment' },
      } as Href,
    },
  } as const;
  const overview = [
    { label: 'Invoices', icon: ReceiptText, color: colors.primary, soft: colors.primarySoft },
    { label: 'Customers', icon: Users, color: colors.pink, soft: colors.pinkSoft },
    { label: 'Products', icon: Package, color: colors.orange, soft: colors.orangeSoft },
    {
      label: 'Cash & bank',
      icon: WalletCards,
      color: colors.secondary,
      soft: colors.secondarySoft,
    },
  ] as const;
  const metrics = [
    {
      ...overview[0],
      value: snapshot?.summary.total_sales_count ?? '—',
      href: '/documents/invoices' as const,
    },
    {
      ...overview[1],
      value: snapshot?.summary.total_customers ?? '—',
      href: { pathname: '/entities/[kind]' as const, params: { kind: 'customers' } },
    },
    {
      ...overview[2],
      value: snapshot?.summary.total_products ?? '—',
      href: { pathname: '/entities/[kind]' as const, params: { kind: 'products' } },
    },
    {
      ...overview[3],
      value: formatCurrency(snapshot?.balances.cash_balance),
      href: '/(tabs)/accounting' as const,
    },
  ];
  const receivablesHref = pullable.has('customers')
    ? ('/entities/customers' as Href)
    : ('/(tabs)/accounting' as Href);
  const payablesHref = pullable.has('vendors')
    ? ('/entities/vendors' as Href)
    : ('/(tabs)/accounting' as Href);
  const draftDetails = latestInvoiceDraft
    ? homeInvoiceDraftDetails(latestInvoiceDraft.payload, latestInvoiceDraft.updatedAt)
    : null;

  useFocusEffect(
    useCallback(() => {
      let active = true;

      if (!session) {
        setLowStockCount(0);
        setLatestInvoiceDraft(null);
        return () => {
          active = false;
        };
      }

      const scopeKey = sessionScopeKey(session);
      void (async () => {
        try {
          const [products, drafts] = await Promise.all([
            listRecords(scopeKey, 'products', '', 10_000),
            listInvoiceDrafts(scopeKey, '', 1),
          ]);
          if (!active) return;
          setLowStockCount(countLowStockProducts(products));
          setLatestInvoiceDraft(drafts[0] ?? null);
        } catch {
          if (!active) return;
          setLowStockCount(0);
          setLatestInvoiceDraft(null);
        }
      })();

      return () => {
        active = false;
      };
    }, [session]),
  );

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          colors={[colors.primary]}
        />
      }
    >
      <LinearGradient
        colors={[colors.surface, colors.primarySoft]}
        end={{ x: 1, y: 1 }}
        start={{ x: 0, y: 0 }}
        style={styles.headerCard}
      >
        <View pointerEvents="none" style={styles.headerGlow} />
        <View pointerEvents="none" style={styles.headerAccent} />
        <View style={styles.headerCopy}>
          <View style={styles.workspaceRow}>
            <View style={styles.workspaceDot} />
            <Text style={styles.workspaceLabel}>YOUR WORKSPACE</Text>
          </View>
          <Text numberOfLines={2} style={styles.companyName}>
            {session?.tenant.name ?? 'Your company'}
          </Text>
          <View style={styles.greetingChip}>
            <Sparkles size={12} color={colors.primary} />
            <Text style={styles.greeting}>Good day,</Text>
            <Text
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              numberOfLines={1}
              style={styles.userName}
            >
              {firstName}
            </Text>
          </View>
        </View>
        <View style={styles.brandCluster}>
          <ConnectedCompanyLogo size={52} radius={17} style={styles.tenantLogo} />
          <View style={styles.syncFloat}>
            <SyncPill compact />
          </View>
        </View>
      </LinearGradient>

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
          <View style={styles.dashboardErrorIcon}>
            <WifiOff size={19} color={colors.danger} />
          </View>
          <View style={styles.dashboardStatusCopy}>
            <Text style={styles.dashboardStatusTitle}>
              {snapshot ? 'Showing saved dashboard data' : 'Dashboard could not connect'}
            </Text>
            <Text style={styles.dashboardStatusText}>{error}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry dashboard connection"
            onPress={() => void refresh()}
            style={styles.retryButton}
          >
            <RefreshCw size={18} color={colors.primary} />
          </Pressable>
        </View>
      ) : null}

      <MonthlyRevenueChartCard
        currency={currency}
        dailyRevenue={snapshot?.dailyRevenue}
        generatedAt={snapshot?.generatedAt}
        summary={snapshot?.summary}
      />

      {actionKeys.length ? (
        <>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Quick actions</Text>
            <Text style={styles.sectionHint}>Your everyday tasks</Text>
          </View>
          <View style={styles.quickActionRow}>
            {actionKeys.map((key) => {
              const action = quickActions[key];
              const Icon = action.icon;
              return (
                <Pressable
                  key={key}
                  accessibilityLabel={`${action.label}, ${action.caption}`}
                  accessibilityRole="button"
                  onPress={() => router.push(action.href)}
                  style={({ pressed }) => [styles.quickAction, pressed && styles.pressed]}
                >
                  <View style={[styles.quickActionIcon, { backgroundColor: action.soft }]}>
                    <Icon size={21} color={action.color} strokeWidth={2.4} />
                  </View>
                  <Text numberOfLines={2} style={styles.quickActionLabel}>
                    {action.label}
                  </Text>
                  <Text style={styles.quickActionCaption}>{action.caption}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      <View style={styles.moneyDueCard}>
        <View style={styles.moneyDueHeader}>
          <View style={styles.moneyDueHeaderIcon}>
            <WalletCards size={19} color={colors.primary} />
          </View>
          <View style={styles.moneyDueHeaderCopy}>
            <Text style={styles.moneyDueTitle}>Money due</Text>
            <Text style={styles.moneyDueSubtitle}>What needs collecting and paying</Text>
          </View>
        </View>
        <View style={styles.moneyDueRow}>
          <Pressable
            accessibilityLabel={`To collect, ${formatCurrency(snapshot?.balances.receivables)}`}
            accessibilityRole="button"
            onPress={() => router.push(receivablesHref)}
            style={({ pressed }) => [styles.moneyDueItem, pressed && styles.pressed]}
          >
            <View style={[styles.moneyDueIcon, { backgroundColor: colors.secondarySoft }]}>
              <ArrowDownLeft size={17} color={colors.secondary} strokeWidth={2.5} />
            </View>
            <Text style={styles.moneyDueLabel}>To collect</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={styles.moneyDueAmount}>
              {formatCurrency(snapshot?.balances.receivables)}
            </Text>
            <Text numberOfLines={1} style={styles.moneyDueHint}>
              {snapshot?.balances.receivables === 0 ? 'Nothing outstanding' : 'Customers owe you'}
            </Text>
          </Pressable>
          <View style={styles.moneyDueDivider} />
          <Pressable
            accessibilityLabel={`To pay, ${formatCurrency(snapshot?.balances.payables)}`}
            accessibilityRole="button"
            onPress={() => router.push(payablesHref)}
            style={({ pressed }) => [styles.moneyDueItem, pressed && styles.pressed]}
          >
            <View style={[styles.moneyDueIcon, { backgroundColor: colors.orangeSoft }]}>
              <ArrowUpRight size={17} color={colors.orange} strokeWidth={2.5} />
            </View>
            <Text style={styles.moneyDueLabel}>To pay</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={styles.moneyDueAmount}>
              {formatCurrency(snapshot?.balances.payables)}
            </Text>
            <Text numberOfLines={1} style={styles.moneyDueHint}>
              {snapshot?.balances.payables === 0 ? 'Nothing outstanding' : 'You owe vendors'}
            </Text>
          </Pressable>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Business overview</Text>
      <View style={styles.grid}>
        {metrics.map(({ label, icon: Icon, color, soft, value, href }) => (
          <Pressable
            key={label}
            accessibilityLabel={`${label}, ${value}`}
            accessibilityRole="button"
            onPress={() => router.push(href as Href)}
            style={({ pressed }) => [styles.metricCard, pressed && styles.pressed]}
          >
            <View style={[styles.metricIcon, { backgroundColor: soft }]}>
              <Icon size={20} color={color} />
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit style={styles.metricValue}>
              {value}
            </Text>
            <Text style={styles.metricLabel}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {latestInvoiceDraft && draftDetails && actionKeys.includes('sale') ? (
        <>
          <Text style={styles.sectionTitle}>Continue working</Text>
          <Pressable
            accessibilityLabel={`Continue invoice draft for ${draftDetails.partyName}`}
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: '/documents/[kind]/edit',
                params: { kind: 'invoices', draftUuid: latestInvoiceDraft.draftUuid },
              })
            }
            style={({ pressed }) => [styles.draftCard, pressed && styles.pressed]}
          >
            <View style={styles.draftIcon}>
              <FilePenLine size={21} color={colors.warning} />
            </View>
            <View style={styles.draftCopy}>
              <View style={styles.draftTitleRow}>
                <Text numberOfLines={1} style={styles.draftTitle}>
                  {draftDetails.partyName}
                </Text>
                <View style={styles.localBadge}>
                  <Text style={styles.localBadgeText}>LOCAL</Text>
                </View>
              </View>
              <Text numberOfLines={1} style={styles.draftMeta}>
                {draftDetails.voucherTypeName} · {draftDetails.savedLabel}
              </Text>
            </View>
            <ChevronRight size={18} color={colors.inkMuted} />
          </Pressable>
        </>
      ) : null}

      {lowStockCount || syncCounts.failed || syncCounts.conflicts ? (
        <>
          <Text style={styles.sectionTitle}>Needs attention</Text>
          <View style={styles.alerts}>
            {lowStockCount ? (
              <Pressable
                accessibilityLabel={`${lowStockCount} low-stock products`}
                accessibilityRole="button"
                onPress={() => router.push('/entities/products' as Href)}
                style={({ pressed }) => [styles.alert, pressed && styles.pressed]}
              >
                <View style={styles.alertIcon}>
                  <Package size={19} color={colors.warning} />
                </View>
                <View style={styles.alertCopy}>
                  <Text style={styles.alertTitle}>Low stock</Text>
                  <Text style={styles.alertText}>
                    {lowStockCount} product{lowStockCount === 1 ? '' : 's'} at or below reorder
                    level
                  </Text>
                </View>
                <ChevronRight size={17} color={colors.inkMuted} />
              </Pressable>
            ) : null}
            {syncCounts.failed || syncCounts.conflicts ? (
              <Pressable
                accessibilityLabel={`${syncCounts.failed} failed syncs and ${syncCounts.conflicts} conflicts`}
                accessibilityRole="button"
                onPress={() => router.push('/sync-center')}
                style={({ pressed }) => [styles.alert, pressed && styles.pressed]}
              >
                <View style={[styles.alertIcon, styles.alertIconDanger]}>
                  <AlertTriangle size={19} color={colors.danger} />
                </View>
                <View style={styles.alertCopy}>
                  <Text style={styles.alertTitle}>Sync review</Text>
                  <Text style={styles.alertText}>
                    {syncCounts.failed} failed · {syncCounts.conflicts} conflict
                    {syncCounts.conflicts === 1 ? '' : 's'}
                  </Text>
                </View>
                <ChevronRight size={17} color={colors.inkMuted} />
              </Pressable>
            ) : null}
          </View>
        </>
      ) : null}

      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>Recent activity</Text>
        <Pressable
          accessibilityLabel="View all accounting vouchers"
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => router.push('/accounting/vouchers')}
        >
          <Text style={styles.viewAll}>View all</Text>
        </Pressable>
      </View>
      {snapshot?.transactions?.length ? (
        <View style={styles.transactionList}>
          {snapshot.transactions.map((transaction) => (
            <Pressable
              key={transaction.id}
              accessibilityLabel={`View ${transaction.type} ${transaction.number}, ${formatCurrency(transaction.amount)}`}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: '/accounting/vouchers/[id]',
                  params: { id: String(transaction.id) },
                })
              }
              style={({ pressed }) => [styles.transactionRow, pressed && styles.pressed]}
            >
              <View style={styles.transactionIcon}>
                <ReceiptText size={19} color={colors.primary} />
              </View>
              <View style={styles.transactionCopy}>
                <Text numberOfLines={1} style={styles.transactionTitle}>
                  {transaction.type} · {transaction.number}
                </Text>
                <Text numberOfLines={1} style={styles.transactionMeta}>
                  {transaction.date ? new Date(transaction.date).toLocaleDateString() : 'No date'}
                  {transaction.narration ? ` · ${transaction.narration}` : ''}
                </Text>
              </View>
              <Text numberOfLines={1} style={styles.transactionAmount}>
                {formatCurrency(transaction.amount)}
              </Text>
              <ChevronRight size={17} color={colors.inkMuted} />
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <ReceiptText size={25} color={colors.primary} />
          </View>
          <Text style={styles.emptyTitle}>No recent activity</Text>
          <Text style={styles.emptyText}>
            Your latest posted transactions will appear here after they reach the backend.
          </Text>
        </View>
      )}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    headerCard: {
      minHeight: 108,
      marginTop: 10,
      paddingVertical: 15,
      paddingLeft: 18,
      paddingRight: 14,
      borderRadius: radius.lg,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
      shadowColor: colors.primaryDark,
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.1,
      shadowRadius: 20,
      elevation: 4,
    },
    headerGlow: {
      position: 'absolute',
      width: 150,
      height: 150,
      borderRadius: 75,
      right: -58,
      top: -74,
      backgroundColor: 'rgba(109,59,245,0.10)',
    },
    headerAccent: {
      position: 'absolute',
      left: 0,
      top: 25,
      bottom: 25,
      width: 3,
      borderTopRightRadius: 3,
      borderBottomRightRadius: 3,
      backgroundColor: colors.primary,
    },
    headerCopy: { flex: 1, minWidth: 0 },
    workspaceRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    workspaceDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
    workspaceLabel: { color: colors.primary, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
    companyName: {
      color: colors.ink,
      fontSize: 17,
      lineHeight: 21,
      fontWeight: '900',
      marginTop: 4,
    },
    greetingChip: {
      alignSelf: 'flex-start',
      maxWidth: '100%',
      minHeight: 28,
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 8,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    greeting: { color: colors.inkMuted, fontSize: 12, fontWeight: '600', marginLeft: 5 },
    userName: { flexShrink: 1, color: colors.ink, fontSize: 12, fontWeight: '800', marginLeft: 4 },
    brandCluster: { width: 66, height: 72, alignItems: 'flex-end', justifyContent: 'flex-start' },
    tenantLogo: { borderWidth: 2, borderColor: colors.surface, ...shadow.card },
    syncFloat: {
      position: 'absolute',
      left: -2,
      bottom: -1,
      borderRadius: radius.pill,
      borderWidth: 3,
      borderColor: colors.surface,
    },
    dashboardStatus: {
      marginTop: 14,
      minHeight: 72,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 14,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    dashboardError: { borderColor: colors.dangerSoft },
    dashboardErrorIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.dangerSoft,
    },
    dashboardStatusCopy: { flex: 1 },
    dashboardStatusTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
    dashboardStatusText: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 3 },
    retryButton: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    sectionTitle: {
      color: colors.ink,
      fontSize: 17,
      fontWeight: '800',
      marginTop: 26,
      marginBottom: 14,
    },
    sectionHint: {
      color: colors.inkMuted,
      fontSize: 10,
      fontWeight: '700',
      marginTop: 26,
      marginBottom: 14,
    },
    quickActionRow: { flexDirection: 'row', gap: 9 },
    quickAction: {
      flex: 1,
      minWidth: 0,
      minHeight: 103,
      padding: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    quickActionIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
    },
    quickActionLabel: {
      color: colors.ink,
      fontSize: 12,
      lineHeight: 15,
      fontWeight: '900',
      minHeight: 30,
      marginTop: 10,
    },
    quickActionCaption: { color: colors.inkMuted, fontSize: 9, fontWeight: '600', marginTop: 2 },
    moneyDueCard: {
      marginTop: 24,
      overflow: 'hidden',
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    moneyDueHeader: {
      minHeight: 65,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      paddingHorizontal: 15,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    moneyDueHeaderIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
    },
    moneyDueHeaderCopy: { flex: 1 },
    moneyDueTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
    moneyDueSubtitle: { color: colors.inkMuted, fontSize: 10, marginTop: 2 },
    moneyDueRow: { flexDirection: 'row', alignItems: 'stretch' },
    moneyDueItem: { flex: 1, minWidth: 0, minHeight: 118, padding: 14 },
    moneyDueDivider: {
      width: StyleSheet.hairlineWidth,
      marginVertical: 14,
      backgroundColor: colors.border,
    },
    moneyDueIcon: {
      width: 30,
      height: 30,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
    },
    moneyDueLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '700', marginTop: 9 },
    moneyDueAmount: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 3 },
    moneyDueHint: { color: colors.inkMuted, fontSize: 9, marginTop: 3 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 },
    metricCard: {
      width: '48%',
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      padding: 16,
      ...shadow.card,
    },
    metricIcon: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    metricValue: { color: colors.ink, fontSize: 22, fontWeight: '800', marginTop: 14 },
    metricLabel: { color: colors.inkMuted, fontSize: 12, marginTop: 3 },
    draftCard: {
      minHeight: 76,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 13,
      borderWidth: 1,
      borderColor: colors.warningSoft,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    draftIcon: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: colors.warningSoft,
    },
    draftCopy: { flex: 1, minWidth: 0 },
    draftTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    draftTitle: { flexShrink: 1, color: colors.ink, fontSize: 13, fontWeight: '900' },
    draftMeta: { color: colors.inkMuted, fontSize: 10, marginTop: 5 },
    localBadge: {
      paddingHorizontal: 6,
      paddingVertical: 3,
      borderRadius: radius.pill,
      backgroundColor: colors.warningSoft,
    },
    localBadgeText: {
      color: colors.warningInk,
      fontSize: 7,
      fontWeight: '900',
      letterSpacing: 0.5,
    },
    sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    viewAll: { color: colors.primary, fontWeight: '700', fontSize: 13, marginTop: 13 },
    transactionList: {
      overflow: 'hidden',
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    transactionRow: {
      minHeight: 68,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 13,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    transactionIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    transactionCopy: { flex: 1, minWidth: 0 },
    transactionTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
    transactionMeta: { color: colors.inkMuted, fontSize: 11, marginTop: 4 },
    transactionAmount: { maxWidth: 105, color: colors.ink, fontSize: 12, fontWeight: '800' },
    emptyCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      alignItems: 'center',
      padding: 24,
      ...shadow.card,
    },
    emptyIcon: {
      width: 52,
      height: 52,
      borderRadius: 17,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyTitle: { color: colors.ink, fontSize: 16, fontWeight: '800', marginTop: 13 },
    emptyText: {
      color: colors.inkMuted,
      fontSize: 13,
      textAlign: 'center',
      lineHeight: 19,
      marginTop: 5,
    },
    alerts: { gap: 9 },
    alert: {
      minHeight: 68,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 13,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    alertIcon: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.warningSoft,
    },
    alertIconDanger: { backgroundColor: colors.dangerSoft },
    alertCopy: { flex: 1 },
    alertTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
    alertText: { color: colors.inkMuted, fontSize: 11, marginTop: 3 },
    pressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
  });
