import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Calculator,
  ChevronRight,
  FileBarChart,
  FileText,
  Plus,
  ReceiptText,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  WifiOff,
  type LucideIcon,
} from 'lucide-react-native';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/ui/Screen';
import { useDashboardSnapshot } from '@/features/dashboard/use-dashboard';
import { homeQuickActionKeys } from '@/features/home/home-content';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type FinancialStat = {
  label: string;
  hint: string;
  value?: number;
  icon: LucideIcon;
  color: string;
  soft: string;
  href: Href;
};

type AccountingAction = {
  label: string;
  caption: string;
  icon: LucideIcon;
  color: string;
  soft: string;
  href: Href;
};

function dashboardFreshness(
  generatedAt: string | undefined,
  loading: boolean,
  hasError: boolean,
): string {
  if (loading && !generatedAt) return 'Loading figures';
  if (!generatedAt) return 'Latest position';

  const timestamp = new Date(generatedAt);
  if (Number.isNaN(timestamp.getTime())) return hasError ? 'Saved figures' : 'Latest position';

  return `${hasError ? 'Saved' : 'Updated'} ${timestamp.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}

export function AccountingScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const { snapshot, loading, refreshing, error, refresh } = useDashboardSnapshot();
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';
  const format = (value?: number) =>
    value == null
      ? '—'
      : `${currency}${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const actionKeys = homeQuickActionKeys({
    sessionRole: session?.user.role,
    bootstrapRole: bootstrap?.user.role,
    permissions: bootstrap?.permissions,
    pushableTables: bootstrap?.sync.pushable_tables,
  });
  const canCreateInvoice = actionKeys.includes('sale');
  const canCreateVoucher = actionKeys.includes('receipt') || actionKeys.includes('payment');
  const netProfit = snapshot?.summary.net_profit;
  const netProfitTone =
    netProfit == null
      ? { color: colors.primary, soft: colors.primarySoft }
      : netProfit < 0
        ? { color: colors.danger, soft: colors.dangerSoft }
        : { color: colors.secondary, soft: colors.secondarySoft };

  const stats: FinancialStat[] = [
    {
      label: 'Total revenue',
      hint: 'All posted revenue',
      value: snapshot?.summary.total_revenue,
      icon: ReceiptText,
      color: colors.primary,
      soft: colors.primarySoft,
      href: { pathname: '/reports', params: { module: 'financial' } },
    },
    {
      label: 'Receivables',
      hint: 'Customers owe you',
      value: snapshot?.balances.receivables,
      icon: ArrowDownLeft,
      color: colors.secondary,
      soft: colors.secondarySoft,
      href: '/crm/customers' as Href,
    },
    {
      label: 'Payables',
      hint: 'You owe vendors',
      value: snapshot?.balances.payables,
      icon: ArrowUpRight,
      color: colors.orange,
      soft: colors.orangeSoft,
      href: '/crm/vendors' as Href,
    },
    {
      label: 'Net profit',
      hint: 'This month',
      value: netProfit,
      icon: netProfit != null && netProfit < 0 ? TrendingDown : TrendingUp,
      color: netProfitTone.color,
      soft: netProfitTone.soft,
      href: { pathname: '/reports', params: { module: 'financial' } },
    },
  ];

  const createActions: AccountingAction[] = [
    ...(canCreateInvoice
      ? [
          {
            label: 'New invoice',
            caption: 'Sales or purchase',
            icon: ReceiptText,
            color: colors.primary,
            soft: colors.primarySoft,
            href: {
              pathname: '/documents/[kind]/edit',
              params: { kind: 'invoices' },
            } as Href,
          },
        ]
      : []),
    ...(canCreateVoucher
      ? [
          {
            label: 'New voucher',
            caption: 'Journal, receipt or payment',
            icon: FileText,
            color: colors.secondary,
            soft: colors.secondarySoft,
            href: '/accounting/vouchers/create' as Href,
          },
        ]
      : []),
  ];

  const tools: AccountingAction[] = [
    {
      label: 'Invoices',
      caption: 'Sales and purchase documents',
      icon: ReceiptText,
      href: '/documents/invoices',
      color: colors.primary,
      soft: colors.primarySoft,
    },
    {
      label: 'Vouchers',
      caption: 'Journals, receipts, payments and contra entries',
      icon: FileText,
      href: '/accounting/vouchers',
      color: colors.secondary,
      soft: colors.secondarySoft,
    },
    {
      label: 'Accounts',
      caption: 'Chart of accounts and ledger balances',
      icon: Building2,
      href: '/accounting/accounts',
      color: colors.orange,
      soft: colors.orangeSoft,
    },
    {
      label: 'Financial reports',
      caption: 'Profit or loss, financial position, cash flows and trial balance',
      icon: FileBarChart,
      href: { pathname: '/reports', params: { module: 'financial' } },
      color: colors.pink,
      soft: colors.pinkSoft,
    },
    {
      label: 'Sync centre',
      caption: 'Pending work, failures and conflicts',
      icon: RefreshCw,
      href: '/sync-center',
      color: colors.warning,
      soft: colors.warningSoft,
    },
  ];

  return (
    <Screen
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          colors={[colors.primary]}
          tintColor={colors.primary}
        />
      }
    >
      <LinearGradient
        colors={[colors.surface, colors.primarySoft]}
        end={{ x: 1, y: 1 }}
        start={{ x: 0, y: 0 }}
        style={styles.moduleHeader}
      >
        <View pointerEvents="none" style={styles.headerGlow} />
        <View pointerEvents="none" style={styles.headerAccent} />
        <View style={styles.headerCopy}>
          <View style={styles.eyebrowRow}>
            <View style={styles.eyebrowDot} />
            <Text style={styles.eyebrow}>FINANCE WORKSPACE</Text>
          </View>
          <Text style={styles.title}>Accounting</Text>
          <Text style={styles.subtitle}>Balances, entries and financial reports</Text>
        </View>
        <View style={styles.headerIcon}>
          <Calculator size={27} color={colors.white} strokeWidth={2.5} />
        </View>
      </LinearGradient>

      {error ? (
        <View style={styles.statusCard}>
          <View style={styles.statusIcon}>
            <WifiOff size={18} color={colors.danger} />
          </View>
          <View style={styles.statusCopy}>
            <Text style={styles.statusTitle}>
              {snapshot ? 'Showing saved accounting figures' : 'Accounting figures unavailable'}
            </Text>
            <Text numberOfLines={2} style={styles.statusText}>
              {error}
            </Text>
          </View>
          <Pressable
            accessibilityLabel="Retry accounting figures"
            accessibilityRole="button"
            hitSlop={4}
            onPress={() => void refresh()}
            style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
          >
            <RefreshCw size={17} color={colors.primary} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle}>Financial snapshot</Text>
        <Text style={styles.sectionHint}>
          {dashboardFreshness(snapshot?.generatedAt, loading, Boolean(error))}
        </Text>
      </View>
      <View style={styles.statGrid}>
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Pressable
              key={stat.label}
              accessibilityLabel={`${stat.label}, ${format(stat.value)}. ${stat.hint}`}
              accessibilityRole="button"
              onPress={() => router.push(stat.href)}
              style={({ pressed }) => [styles.statCard, pressed && styles.pressed]}
            >
              <View style={[styles.statIcon, { backgroundColor: stat.soft }]}>
                <Icon size={20} color={stat.color} strokeWidth={2.4} />
              </View>
              <Text style={styles.statLabel}>{stat.label}</Text>
              <Text
                adjustsFontSizeToFit
                minimumFontScale={0.55}
                numberOfLines={1}
                style={styles.statValue}
              >
                {format(stat.value)}
              </Text>
              <Text numberOfLines={1} style={styles.statHint}>
                {stat.hint}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {createActions.length ? (
        <>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Quick actions</Text>
            <Text style={styles.sectionHint}>Create an entry</Text>
          </View>
          <View style={styles.createGrid}>
            {createActions.map((action) => {
              const Icon = action.icon;
              return (
                <Pressable
                  key={action.label}
                  accessibilityLabel={action.label}
                  accessibilityRole="button"
                  onPress={() => router.push(action.href)}
                  style={({ pressed }) => [styles.createCard, pressed && styles.pressed]}
                >
                  <View style={[styles.createIcon, { backgroundColor: action.soft }]}>
                    <Icon size={21} color={action.color} strokeWidth={2.4} />
                  </View>
                  <View style={styles.createCopy}>
                    <Text style={styles.createLabel}>{action.label}</Text>
                    <Text numberOfLines={2} style={styles.createCaption}>
                      {action.caption}
                    </Text>
                  </View>
                  <View style={[styles.createPlus, { backgroundColor: action.soft }]}>
                    <Plus size={16} color={action.color} strokeWidth={2.8} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle}>Accounting tools</Text>
        <Text style={styles.sectionHint}>Manage your books</Text>
      </View>
      <View style={styles.toolList}>
        {tools.map((tool, index) => {
          const Icon = tool.icon;
          return (
            <Pressable
              key={tool.label}
              accessibilityLabel={`${tool.label}. ${tool.caption}`}
              accessibilityRole="button"
              onPress={() => router.push(tool.href)}
              style={({ pressed }) => [
                styles.toolRow,
                index < tools.length - 1 && styles.toolDivider,
                pressed && styles.toolPressed,
              ]}
            >
              <View style={[styles.toolIcon, { backgroundColor: tool.soft }]}>
                <Icon size={21} color={tool.color} strokeWidth={2.3} />
              </View>
              <View style={styles.toolCopy}>
                <Text style={styles.toolLabel}>{tool.label}</Text>
                <Text numberOfLines={2} style={styles.toolCaption}>
                  {tool.caption}
                </Text>
              </View>
              <ChevronRight size={18} color={colors.inkMuted} />
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingBottom: 52 },
    moduleHeader: {
      minHeight: 112,
      marginTop: 10,
      paddingVertical: 17,
      paddingLeft: 18,
      paddingRight: 16,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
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
      right: -55,
      top: -72,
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
    eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    eyebrowDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
    eyebrow: { color: colors.primary, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
    title: { color: colors.ink, fontSize: 23, lineHeight: 28, fontWeight: '900', marginTop: 5 },
    subtitle: {
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 17,
      fontWeight: '600',
      marginTop: 3,
    },
    headerIcon: {
      width: 54,
      height: 54,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 18,
      borderWidth: 3,
      borderColor: colors.surface,
      backgroundColor: colors.primary,
      ...shadow.card,
    },
    statusCard: {
      minHeight: 68,
      marginTop: 14,
      padding: 13,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      borderWidth: 1,
      borderColor: colors.dangerSoft,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    statusIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.dangerSoft,
    },
    statusCopy: { flex: 1, minWidth: 0 },
    statusTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    statusText: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, marginTop: 3 },
    retryButton: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    sectionHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    sectionTitle: {
      flexShrink: 1,
      color: colors.ink,
      fontSize: 17,
      fontWeight: '800',
      marginTop: 26,
      marginBottom: 14,
    },
    sectionHint: {
      flexShrink: 1,
      color: colors.inkMuted,
      fontSize: 10,
      fontWeight: '700',
      textAlign: 'right',
      marginTop: 26,
      marginBottom: 14,
    },
    statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    statCard: {
      flexGrow: 1,
      flexBasis: '46%',
      minWidth: 140,
      minHeight: 138,
      padding: 15,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    statIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
    },
    statLabel: { color: colors.inkMuted, fontSize: 11, fontWeight: '700', marginTop: 11 },
    statValue: { color: colors.ink, fontSize: 19, fontWeight: '900', marginTop: 4 },
    statHint: { color: colors.inkMuted, fontSize: 9, marginTop: 4 },
    createGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    createCard: {
      flexGrow: 1,
      flexBasis: '46%',
      minWidth: 140,
      minHeight: 112,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    createIcon: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
    },
    createCopy: { minWidth: 0, paddingRight: 26 },
    createLabel: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: 10 },
    createCaption: { color: colors.inkMuted, fontSize: 9, lineHeight: 13, marginTop: 3 },
    createPlus: {
      position: 'absolute',
      top: 14,
      right: 14,
      width: 28,
      height: 28,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
    },
    toolList: {
      overflow: 'hidden',
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    toolRow: {
      minHeight: 80,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    toolDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    toolPressed: { backgroundColor: colors.primarySoft },
    toolIcon: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
    },
    toolCopy: { flex: 1, minWidth: 0 },
    toolLabel: { color: colors.ink, fontSize: 14, fontWeight: '900' },
    toolCaption: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, marginTop: 3 },
    pressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
  });
