import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, type Href } from 'expo-router';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  ChevronRight,
  FileText,
  Plus,
  RefreshCw,
  ReceiptText,
  Store,
  UserPlus,
  Users,
  UsersRound,
  WifiOff,
  type LucideIcon,
} from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/ui/Screen';
import { getRecordSummary, type RecordSummary } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import {
  canCreateMobileInvoice,
  canCreateMobileParty,
  hasOwnerRole,
} from '@/features/documents/invoice-permissions';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type CrmOverview = {
  customers: RecordSummary;
  vendors: RecordSummary;
};

type CrmAction = {
  label: string;
  caption: string;
  icon: LucideIcon;
  href: Href;
  color: string;
  soft: string;
};

const emptySummary: RecordSummary = { total: 0, active: 0, outstanding: 0 };

export function CrmScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const syncStatus = useSyncStore((state) => state.status);
  const syncError = useSyncStore((state) => state.error);
  const [overview, setOverview] = useState<CrmOverview | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const pullable = useMemo(
    () => new Set(bootstrap?.sync.pullable_tables ?? []),
    [bootstrap?.sync.pullable_tables],
  );
  const pushable = useMemo(
    () => new Set(bootstrap?.sync.pushable_tables ?? []),
    [bootstrap?.sync.pushable_tables],
  );
  const permissions = useMemo(
    () => new Set(bootstrap?.permissions.map((permission) => permission.toLocaleLowerCase()) ?? []),
    [bootstrap?.permissions],
  );
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';
  const partyAccess = {
    sessionRole: session?.user.role,
    bootstrapRole: bootstrap?.user.role,
    permissions: bootstrap?.permissions,
    pushableTables: bootstrap?.sync.pushable_tables,
  };
  const canAddCustomer = canCreateMobileParty(partyAccess, 'customers');
  const canAddVendor = canCreateMobileParty(partyAccess, 'vendors');
  const canCreateInvoice = canCreateMobileInvoice(partyAccess);
  const canManageVouchers =
    hasOwnerRole(partyAccess) ||
    permissions.has('accounting.vouchers.manage') ||
    permissions.has('accounting.payments.manage');
  const hasVoucherCapability = pullable.has('vouchers') || pushable.has('vouchers');
  const canRecordReceipt = canManageVouchers && hasVoucherCapability && syncStatus !== 'offline';
  const canViewCrmReports =
    hasOwnerRole(partyAccess) ||
    permissions.has('reports.view') ||
    permissions.has('reports.crm.view') ||
    permissions.has('crm.reports.view');

  const loadOverview = useCallback(async () => {
    if (!scopeKey) {
      setOverview(null);
      return;
    }

    try {
      const [customers, vendors] = await Promise.all([
        pullable.has('customers') ? getRecordSummary(scopeKey, 'customers') : emptySummary,
        pullable.has('vendors') ? getRecordSummary(scopeKey, 'vendors') : emptySummary,
      ]);
      setOverview({ customers, vendors });
      setOverviewError(null);
    } catch (error) {
      setOverviewError(error instanceof Error ? error.message : 'Could not load the CRM summary.');
    }
  }, [pullable, scopeKey]);

  const refreshOverview = useCallback(async () => {
    setRefreshing(true);
    try {
      await sync();
      await loadOverview();
    } finally {
      setRefreshing(false);
    }
  }, [loadOverview, sync]);

  useFocusEffect(
    useCallback(() => {
      void loadOverview();
    }, [loadOverview]),
  );

  const formatMoney = (value: number) =>
    `${currency}${value.toLocaleString(undefined, {
      maximumFractionDigits: 2,
    })}`;

  const formatCount = (value: number | undefined) => value?.toLocaleString() ?? '\u2014';

  const statusMessage =
    overviewError ??
    (syncStatus === 'offline'
      ? 'CRM records saved on this device are still available. Reconnect to load recent changes.'
      : syncStatus === 'error'
        ? syncError || 'Your saved CRM records are available. Try syncing again.'
        : null);
  const statusTitle = overviewError
    ? overview
      ? 'Showing your last CRM summary'
      : 'CRM summary unavailable'
    : syncStatus === 'offline'
      ? 'Working offline'
      : 'Sync needs attention';
  const statusIsError = Boolean(overviewError) || syncStatus === 'error';
  const StatusIcon = syncStatus === 'offline' && !overviewError ? WifiOff : AlertCircle;

  const relationshipItems: CrmAction[] = [
    ...(pullable.has('customers')
      ? [
          {
            label: 'Customers',
            caption: canAddCustomer
              ? 'Profiles, balances, statements and offline updates'
              : 'Profiles, balances and statements available offline',
            icon: UsersRound,
            href: '/entities/customers' as Href,
            color: colors.pink,
            soft: colors.pinkSoft,
          },
        ]
      : []),
    ...(pullable.has('vendors')
      ? [
          {
            label: 'Vendors',
            caption: canAddVendor
              ? 'Supplier contacts, payables and offline updates'
              : 'Supplier contacts and payables available offline',
            icon: Store,
            href: '/entities/vendors' as Href,
            color: colors.orange,
            soft: colors.orangeSoft,
          },
        ]
      : []),
  ];

  const salesItems: CrmAction[] = [
    ...(pullable.has('quotations')
      ? [
          {
            label: 'Quotations',
            caption: pushable.has('quotations')
              ? 'Prepare and follow up customer offers'
              : 'Review customer offers and their status',
            icon: FileText,
            href: '/documents/quotations' as Href,
            color: colors.primary,
            soft: colors.primarySoft,
          },
        ]
      : []),
    ...(pullable.has('vouchers')
      ? [
          {
            label: 'Invoices',
            caption: canCreateInvoice
              ? 'Create invoices and monitor customer balances'
              : 'Review invoices and customer balances',
            icon: ReceiptText,
            href: '/documents/invoices' as Href,
            color: colors.orange,
            soft: colors.orangeSoft,
          },
        ]
      : []),
    ...(canRecordReceipt
      ? [
          {
            label: 'Record receipt',
            caption: 'Record money received from a customer',
            icon: ArrowDownLeft,
            href: {
              pathname: '/accounting/vouchers/create',
              params: { workflow: 'receipt' },
            } as Href,
            color: colors.secondary,
            soft: colors.secondarySoft,
          },
        ]
      : []),
    ...(canViewCrmReports
      ? [
          {
            label: 'CRM report',
            caption: 'Receivables, payables and customer follow-up insights',
            icon: BarChart3,
            href: '/crm/reports' as Href,
            color: colors.primary,
            soft: colors.primarySoft,
          },
        ]
      : []),
  ];

  const createItems: CrmAction[] = [
    ...(canAddCustomer
      ? [
          {
            label: 'Add customer',
            caption: 'Create a customer profile',
            icon: UserPlus,
            href: {
              pathname: '/entities/[kind]/edit',
              params: { kind: 'customers' },
            } as Href,
            color: colors.pink,
            soft: colors.pinkSoft,
          },
        ]
      : []),
    ...(canAddVendor
      ? [
          {
            label: 'Add vendor',
            caption: 'Create a supplier profile',
            icon: Store,
            href: {
              pathname: '/entities/[kind]/edit',
              params: { kind: 'vendors' },
            } as Href,
            color: colors.orange,
            soft: colors.orangeSoft,
          },
        ]
      : []),
  ];

  const hasCrmTools = relationshipItems.length > 0 || salesItems.length > 0;

  return (
    <Screen
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refreshOverview()}
          colors={[colors.primary]}
          tintColor={colors.primary}
        />
      }
    >
      <LinearGradient
        colors={[colors.surface, colors.pinkSoft]}
        end={{ x: 1, y: 1 }}
        start={{ x: 0, y: 0 }}
        style={styles.moduleHeader}
      >
        <View pointerEvents="none" style={styles.headerGlow} />
        <View pointerEvents="none" style={styles.headerAccent} />
        <View style={styles.headerCopy}>
          <View style={styles.eyebrowRow}>
            <View style={styles.eyebrowDot} />
            <Text style={styles.eyebrow}>RELATIONSHIP WORKSPACE</Text>
          </View>
          <Text style={styles.title}>CRM</Text>
          <Text style={styles.subtitle}>Customers, vendors, sales and collections</Text>
        </View>
        <View style={styles.headerIcon}>
          <UsersRound size={27} color={colors.white} strokeWidth={2.5} />
        </View>
      </LinearGradient>

      {statusMessage ? (
        <View style={[styles.statusCard, statusIsError && styles.statusErrorCard]}>
          <View style={[styles.statusIcon, statusIsError && styles.statusErrorIcon]}>
            <StatusIcon size={18} color={statusIsError ? colors.danger : colors.warning} />
          </View>
          <View style={styles.statusCopy}>
            <Text style={styles.statusTitle}>{statusTitle}</Text>
            <Text numberOfLines={2} style={styles.statusText}>
              {statusMessage}
            </Text>
          </View>
          <Pressable
            accessibilityLabel="Retry CRM summary"
            accessibilityRole="button"
            hitSlop={4}
            onPress={() => void refreshOverview()}
            style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
          >
            <RefreshCw size={17} color={statusIsError ? colors.danger : colors.warning} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle}>Relationship snapshot</Text>
        <Text style={styles.sectionHint}>
          {overview
            ? syncStatus === 'offline'
              ? 'Saved on this device'
              : 'Available offline'
            : 'Loading records'}
        </Text>
      </View>
      <View style={styles.statGrid}>
        <Pressable
          accessibilityLabel={`Customers, ${formatCount(overview?.customers.total)}. ${formatCount(overview?.customers.active)} active`}
          accessibilityRole="button"
          accessibilityState={{ disabled: !pullable.has('customers') }}
          disabled={!pullable.has('customers')}
          onPress={() => router.push('/entities/customers' as Href)}
          style={({ pressed }) => [
            styles.statCard,
            !pullable.has('customers') && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          <View style={[styles.statIcon, { backgroundColor: colors.pinkSoft }]}>
            <UsersRound size={20} color={colors.pink} />
          </View>
          <Text style={styles.statLabel}>Customers</Text>
          <Text style={styles.statValue}>{formatCount(overview?.customers.total)}</Text>
          <Text numberOfLines={1} style={styles.statHint}>
            {formatCount(overview?.customers.active)} active
          </Text>
        </Pressable>
        <Pressable
          accessibilityLabel={`Vendors, ${formatCount(overview?.vendors.total)}. ${formatCount(overview?.vendors.active)} active`}
          accessibilityRole="button"
          accessibilityState={{ disabled: !pullable.has('vendors') }}
          disabled={!pullable.has('vendors')}
          onPress={() => router.push('/entities/vendors' as Href)}
          style={({ pressed }) => [
            styles.statCard,
            !pullable.has('vendors') && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          <View style={[styles.statIcon, { backgroundColor: colors.orangeSoft }]}>
            <Users size={20} color={colors.orange} />
          </View>
          <Text style={styles.statLabel}>Vendors</Text>
          <Text style={styles.statValue}>{formatCount(overview?.vendors.total)}</Text>
          <Text numberOfLines={1} style={styles.statHint}>
            {formatCount(overview?.vendors.active)} active
          </Text>
        </Pressable>
        <Pressable
          accessibilityLabel={`Receivable, ${overview ? formatMoney(overview.customers.outstanding) : '\u2014'}. Customers owe you`}
          accessibilityRole="button"
          accessibilityState={{ disabled: !pullable.has('customers') }}
          disabled={!pullable.has('customers')}
          onPress={() => router.push('/entities/customers' as Href)}
          style={({ pressed }) => [
            styles.statCard,
            !pullable.has('customers') && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          <View style={[styles.statIcon, { backgroundColor: colors.secondarySoft }]}>
            <ArrowDownLeft size={20} color={colors.secondary} />
          </View>
          <Text style={styles.statLabel}>Receivable</Text>
          <Text
            adjustsFontSizeToFit
            minimumFontScale={0.55}
            numberOfLines={1}
            style={styles.statValue}
          >
            {overview ? formatMoney(overview.customers.outstanding) : '\u2014'}
          </Text>
          <Text numberOfLines={1} style={styles.statHint}>
            Customers owe you
          </Text>
        </Pressable>
        <Pressable
          accessibilityLabel={`Payable, ${overview ? formatMoney(overview.vendors.outstanding) : '\u2014'}. You owe vendors`}
          accessibilityRole="button"
          accessibilityState={{ disabled: !pullable.has('vendors') }}
          disabled={!pullable.has('vendors')}
          onPress={() => router.push('/entities/vendors' as Href)}
          style={({ pressed }) => [
            styles.statCard,
            !pullable.has('vendors') && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          <View style={[styles.statIcon, { backgroundColor: colors.warningSoft }]}>
            <ArrowUpRight size={20} color={colors.warning} />
          </View>
          <Text style={styles.statLabel}>Payable</Text>
          <Text
            adjustsFontSizeToFit
            minimumFontScale={0.55}
            numberOfLines={1}
            style={styles.statValue}
          >
            {overview ? formatMoney(overview.vendors.outstanding) : '\u2014'}
          </Text>
          <Text numberOfLines={1} style={styles.statHint}>
            You owe vendors
          </Text>
        </Pressable>
      </View>

      {createItems.length ? (
        <>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Quick actions</Text>
            <Text style={styles.sectionHint}>Grow your relationships</Text>
          </View>
          <View style={styles.createGrid}>
            {createItems.map((item) => {
              const Icon = item.icon;
              return (
                <Pressable
                  key={item.label}
                  accessibilityLabel={`${item.label}. ${item.caption}`}
                  accessibilityRole="button"
                  onPress={() => router.push(item.href)}
                  style={({ pressed }) => [styles.createCard, pressed && styles.pressed]}
                >
                  <View style={[styles.createIcon, { backgroundColor: item.soft }]}>
                    <Icon size={21} color={item.color} strokeWidth={2.4} />
                  </View>
                  <View style={styles.createCopy}>
                    <Text style={styles.createLabel}>{item.label}</Text>
                    <Text numberOfLines={2} style={styles.createCaption}>
                      {item.caption}
                    </Text>
                  </View>
                  <View style={[styles.createPlus, { backgroundColor: item.soft }]}>
                    <Plus size={16} color={item.color} strokeWidth={2.8} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      {relationshipItems.length ? (
        <>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Relationships</Text>
            <Text style={styles.sectionHint}>People you work with</Text>
          </View>
          <View style={styles.toolList}>
            {relationshipItems.map((item, index) => {
              const Icon = item.icon;
              return (
                <Pressable
                  key={item.label}
                  accessibilityLabel={`${item.label}. ${item.caption}`}
                  accessibilityRole="button"
                  onPress={() => router.push(item.href)}
                  style={({ pressed }) => [
                    styles.toolRow,
                    index < relationshipItems.length - 1 && styles.toolDivider,
                    pressed && styles.toolPressed,
                  ]}
                >
                  <View style={[styles.toolIcon, { backgroundColor: item.soft }]}>
                    <Icon size={21} color={item.color} strokeWidth={2.3} />
                  </View>
                  <View style={styles.toolCopy}>
                    <Text style={styles.toolLabel}>{item.label}</Text>
                    <Text numberOfLines={2} style={styles.toolCaption}>
                      {item.caption}
                    </Text>
                  </View>
                  <ChevronRight size={18} color={colors.inkMuted} />
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      {salesItems.length ? (
        <>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Sales & collections</Text>
            <Text style={styles.sectionHint}>Move work forward</Text>
          </View>
          <View style={styles.toolList}>
            {salesItems.map((item, index) => {
              const Icon = item.icon;
              return (
                <Pressable
                  key={item.label}
                  accessibilityLabel={`${item.label}. ${item.caption}`}
                  accessibilityRole="button"
                  onPress={() => router.push(item.href)}
                  style={({ pressed }) => [
                    styles.toolRow,
                    index < salesItems.length - 1 && styles.toolDivider,
                    pressed && styles.toolPressed,
                  ]}
                >
                  <View style={[styles.toolIcon, { backgroundColor: item.soft }]}>
                    <Icon size={21} color={item.color} strokeWidth={2.3} />
                  </View>
                  <View style={styles.toolCopy}>
                    <Text style={styles.toolLabel}>{item.label}</Text>
                    <Text numberOfLines={2} style={styles.toolCaption}>
                      {item.caption}
                    </Text>
                  </View>
                  <ChevronRight size={18} color={colors.inkMuted} />
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      {!hasCrmTools ? (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <UsersRound size={27} color={colors.primary} />
          </View>
          <Text style={styles.emptyTitle}>CRM data is not available yet</Text>
          <Text style={styles.emptyText}>
            Connect and sync this company to load the CRM tools allowed for your role.
          </Text>
        </View>
      ) : null}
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
      backgroundColor: 'rgba(226,74,144,0.11)',
    },
    headerAccent: {
      position: 'absolute',
      left: 0,
      top: 25,
      bottom: 25,
      width: 3,
      borderTopRightRadius: 3,
      borderBottomRightRadius: 3,
      backgroundColor: colors.pink,
    },
    headerCopy: { flex: 1, minWidth: 0 },
    eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    eyebrowDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.pink },
    eyebrow: { color: colors.pink, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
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
      backgroundColor: colors.pink,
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
      borderColor: colors.warningSoft,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    statusIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.warningSoft,
    },
    statusErrorCard: { borderColor: colors.dangerSoft },
    statusErrorIcon: { backgroundColor: colors.dangerSoft },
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
    emptyCard: {
      marginTop: 24,
      alignItems: 'center',
      padding: 24,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    emptyIcon: {
      width: 54,
      height: 54,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 18,
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: {
      color: colors.ink,
      fontSize: 16,
      fontWeight: '800',
      textAlign: 'center',
      marginTop: 12,
    },
    emptyText: {
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
      marginTop: 6,
    },
    disabled: { opacity: 0.55 },
    pressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
  });
