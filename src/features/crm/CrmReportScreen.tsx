import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, type Href } from 'expo-router';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  BriefcaseBusiness,
  ChevronRight,
  Clock3,
  FileText,
  RefreshCw,
  Store,
  Target,
  TrendingUp,
  UsersRound,
  WifiOff,
} from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { listAllRecords, type LocalRecord } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import {
  buildCrmReportSnapshot,
  type CrmReportSnapshot,
  type QuotationStatus,
} from '@/features/crm/crm-report-data';
import { hasOwnerRole } from '@/features/documents/invoice-permissions';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

const statusLabels: Record<QuotationStatus, string> = {
  draft: 'Draft',
  sent: 'Awaiting reply',
  accepted: 'Accepted',
  rejected: 'Rejected',
  expired: 'Expired',
  converted: 'Converted',
  other: 'Other',
};

type ScopedReportState = {
  scopeKey: string;
  snapshot: CrmReportSnapshot | null;
  loading: boolean;
  error: string | null;
};

function freshnessLabel(value: string | null): string {
  if (!value) return 'Saved CRM records on this device';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Saved CRM records on this device';
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? `Updated ${date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
    : `Updated ${date.toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })}`;
}

export function CrmReportScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const syncStatus = useSyncStore((state) => state.status);
  const syncError = useSyncStore((state) => state.error);
  const lastSyncedAt = useSyncStore((state) => state.lastSyncedAt);
  const [reportState, setReportState] = useState<ScopedReportState | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const requestIdRef = useRef(0);
  const reportForScope = reportState?.scopeKey === scopeKey ? reportState : null;
  const report = reportForScope?.snapshot ?? null;
  const loading = reportForScope?.loading ?? true;
  const loadError = reportForScope?.error ?? null;
  const pullable = useMemo(
    () => new Set(bootstrap?.sync.pullable_tables ?? []),
    [bootstrap?.sync.pullable_tables],
  );
  const permissions = useMemo(
    () => new Set(bootstrap?.permissions.map((permission) => permission.toLocaleLowerCase()) ?? []),
    [bootstrap?.permissions],
  );
  const canViewReport =
    hasOwnerRole({ sessionRole: session?.user.role, bootstrapRole: bootstrap?.user.role }) ||
    permissions.has('reports.view') ||
    permissions.has('reports.crm.view') ||
    permissions.has('crm.reports.view');
  const accessDenied = bootstrap !== null && !canViewReport;
  const customersAvailable = pullable.has('customers');
  const vendorsAvailable = pullable.has('vendors');
  const quotationsAvailable = pullable.has('quotations');
  const positionAvailable = customersAvailable && vendorsAvailable;
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    if (!scopeKey || accessDenied) {
      setReportState(null);
      return;
    }

    setReportState((current) =>
      current?.scopeKey === scopeKey
        ? { ...current, loading: current.snapshot === null, error: null }
        : { scopeKey, snapshot: null, loading: true, error: null },
    );

    try {
      const [customers, vendors, quotations] = await Promise.all([
        customersAvailable
          ? listAllRecords(scopeKey, 'customers')
          : Promise.resolve<LocalRecord[]>([]),
        vendorsAvailable ? listAllRecords(scopeKey, 'vendors') : Promise.resolve<LocalRecord[]>([]),
        quotationsAvailable
          ? listAllRecords(scopeKey, 'quotations')
          : Promise.resolve<LocalRecord[]>([]),
      ]);
      if (requestId !== requestIdRef.current) return;
      setReportState({
        scopeKey,
        snapshot: buildCrmReportSnapshot({ customers, vendors, quotations }),
        loading: false,
        error: null,
      });
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      const message =
        error instanceof Error ? error.message : 'Could not read the saved CRM report.';
      setReportState((current) =>
        current?.scopeKey === scopeKey
          ? { ...current, loading: false, error: message }
          : { scopeKey, snapshot: null, loading: false, error: message },
      );
    }
  }, [accessDenied, customersAvailable, quotationsAvailable, scopeKey, vendorsAvailable]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await sync();
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load, sync]);

  const money = (value: number) => {
    const sign = value < 0 ? '-' : '';
    return `${sign}${currency}${Math.abs(value).toLocaleString(undefined, {
      maximumFractionDigits: 2,
    })}`;
  };
  const reportReady = report !== null;
  const sourceUpdatedAt = lastSyncedAt ?? report?.recordsUpdatedAt ?? null;
  const netPositive = (report?.netPosition ?? 0) >= 0;
  const statusEntries = report
    ? (Object.entries(report.quotations.statuses) as [QuotationStatus, number][]).filter(
        ([, count]) => count > 0,
      )
    : [];
  const topOutstandingBalance = report?.topOutstandingCustomers[0]?.amount ?? 0;
  const topSpend = report?.topCustomersBySpend[0]?.amount ?? 0;
  const statusMessage = loadError
    ? report
      ? 'The saved report could not be refreshed. The previous device copy is still shown.'
      : loadError
    : syncStatus === 'offline'
      ? 'This report is using CRM records saved on this device.'
      : syncStatus === 'error'
        ? syncError || 'Your saved CRM report remains available. Try syncing again.'
        : null;
  const StatusIcon = syncStatus === 'offline' && !loadError ? WifiOff : AlertCircle;

  if (accessDenied) {
    return (
      <Screen contentContainerStyle={styles.content}>
        <AppHeader back title="CRM report" subtitle="Relationship health at a glance" />
        <View accessibilityRole="alert" style={styles.loadingCard}>
          <View style={styles.errorIcon}>
            <AlertCircle size={27} color={colors.danger} />
          </View>
          <Text style={styles.loadingTitle}>CRM report is unavailable</Text>
          <Text style={styles.loadingText}>
            Your current role does not have CRM reporting permission.
          </Text>
        </View>
      </Screen>
    );
  }

  if (loading && !report) {
    return (
      <Screen contentContainerStyle={styles.content}>
        <AppHeader back title="CRM report" subtitle="Relationship health at a glance" />
        <View style={styles.loadingCard}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingTitle}>Preparing your CRM report</Text>
          <Text style={styles.loadingText}>
            Reading relationships and quotations saved offline.
          </Text>
        </View>
      </Screen>
    );
  }

  if (!report && loadError) {
    return (
      <Screen contentContainerStyle={styles.content}>
        <AppHeader back title="CRM report" subtitle="Relationship health at a glance" />
        <View style={styles.loadingCard}>
          <View style={styles.errorIcon}>
            <AlertCircle size={27} color={colors.danger} />
          </View>
          <Text style={styles.loadingTitle}>CRM report could not be opened</Text>
          <Text style={styles.loadingText}>{loadError}</Text>
          <Pressable
            accessibilityLabel="Retry opening CRM report"
            accessibilityRole="button"
            onPress={() => void load()}
            style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
          >
            <RefreshCw size={17} color={colors.white} />
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      </Screen>
    );
  }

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
      <AppHeader
        back
        title="CRM report"
        subtitle="Relationship health from your saved records"
        action={
          <Pressable
            accessibilityLabel="Refresh CRM report"
            accessibilityRole="button"
            onPress={() => void refresh()}
            style={({ pressed }) => [styles.headerAction, pressed && styles.pressed]}
          >
            <RefreshCw size={20} color={colors.primary} />
          </Pressable>
        }
      />

      {statusMessage ? (
        <View
          style={[
            styles.notice,
            (syncStatus === 'error' || Boolean(loadError)) && styles.errorNotice,
          ]}
        >
          <StatusIcon
            size={19}
            color={syncStatus === 'error' || loadError ? colors.danger : colors.warning}
          />
          <View style={styles.flex}>
            <Text style={styles.noticeTitle}>
              {loadError
                ? 'Showing the previous report'
                : syncStatus === 'offline'
                  ? 'Working offline'
                  : 'Sync needs attention'}
            </Text>
            <Text style={styles.noticeText}>{statusMessage}</Text>
          </View>
          <Pressable
            accessibilityLabel="Retry CRM report sync"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => void refresh()}
            style={({ pressed }) => pressed && styles.iconPressed}
          >
            <RefreshCw size={18} color={colors.primary} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.sourceRow}>
        <View style={styles.sourceDot} />
        <Text style={styles.sourceText}>
          {refreshing || syncStatus === 'syncing'
            ? 'Refreshing saved CRM records...'
            : `${freshnessLabel(sourceUpdatedAt)} · available offline`}
        </Text>
      </View>

      <LinearGradient
        accessibilityLabel={
          positionAvailable && reportReady
            ? `Net relationship position, ${money(report.netPosition)}`
            : 'Net relationship position is unavailable'
        }
        colors={[colors.primary, colors.primaryDark]}
        end={{ x: 1, y: 1 }}
        start={{ x: 0, y: 0 }}
        style={styles.netCard}
      >
        <View pointerEvents="none" style={styles.netGlow} />
        <View style={styles.netTopRow}>
          <View>
            <Text style={styles.netEyebrow}>RELATIONSHIP POSITION</Text>
            <Text style={styles.netLabel}>Net balance</Text>
          </View>
          <View style={styles.netIcon}>
            <BarChart3 size={22} color={colors.white} />
          </View>
        </View>
        <Text
          adjustsFontSizeToFit
          minimumFontScale={0.62}
          numberOfLines={1}
          style={styles.netValue}
        >
          {positionAvailable && reportReady ? money(report.netPosition) : '—'}
        </Text>
        <Text style={styles.netCaption}>
          {!positionAvailable
            ? 'Customer and vendor balances are required for this position.'
            : netPositive
              ? 'More is owed to you than you currently owe vendors.'
              : 'Your vendor payables currently exceed customer receivables.'}
        </Text>
      </LinearGradient>

      <View style={styles.positionGrid}>
        <Pressable
          accessibilityLabel={`Receivable, ${customersAvailable && reportReady ? money(report.customers.outstanding) : 'unavailable'}`}
          accessibilityRole="button"
          accessibilityState={{ disabled: !customersAvailable }}
          disabled={!customersAvailable}
          onPress={() => router.push('/crm/customers' as Href)}
          style={({ pressed }) => [styles.positionCard, pressed && styles.pressed]}
        >
          <View style={[styles.positionIcon, { backgroundColor: colors.secondarySoft }]}>
            <ArrowDownLeft size={19} color={colors.secondary} />
          </View>
          <Text style={styles.positionLabel}>Receivable</Text>
          <Text
            adjustsFontSizeToFit
            minimumFontScale={0.62}
            numberOfLines={1}
            style={styles.positionValue}
          >
            {customersAvailable && reportReady ? money(report.customers.outstanding) : '—'}
          </Text>
          <Text style={styles.positionHint}>
            {customersAvailable && reportReady
              ? `${report.customers.outstandingCount.toLocaleString()} customer${report.customers.outstandingCount === 1 ? '' : 's'} owing`
              : 'Not downloaded'}
          </Text>
        </Pressable>
        <Pressable
          accessibilityLabel={`Payable, ${vendorsAvailable && reportReady ? money(report.vendors.outstanding) : 'unavailable'}`}
          accessibilityRole="button"
          accessibilityState={{ disabled: !vendorsAvailable }}
          disabled={!vendorsAvailable}
          onPress={() => router.push('/crm/vendors' as Href)}
          style={({ pressed }) => [styles.positionCard, pressed && styles.pressed]}
        >
          <View style={[styles.positionIcon, { backgroundColor: colors.warningSoft }]}>
            <ArrowUpRight size={19} color={colors.warning} />
          </View>
          <Text style={styles.positionLabel}>Payable</Text>
          <Text
            adjustsFontSizeToFit
            minimumFontScale={0.62}
            numberOfLines={1}
            style={styles.positionValue}
          >
            {vendorsAvailable && reportReady ? money(report.vendors.outstanding) : '—'}
          </Text>
          <Text style={styles.positionHint}>
            {vendorsAvailable && reportReady
              ? `${report.vendors.outstandingCount.toLocaleString()} vendor${report.vendors.outstandingCount === 1 ? '' : 's'} owed`
              : 'Not downloaded'}
          </Text>
        </Pressable>
      </View>

      <View style={styles.sectionHeading}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Relationship base
        </Text>
        <Text style={styles.sectionHint}>Saved profiles</Text>
      </View>
      <View style={styles.relationshipCard}>
        <Pressable
          accessibilityLabel={`${customersAvailable && reportReady ? report.customers.total : 'No'} customers. Open customers`}
          accessibilityRole="button"
          accessibilityState={{ disabled: !customersAvailable }}
          disabled={!customersAvailable}
          onPress={() => router.push('/crm/customers' as Href)}
          style={({ pressed }) => [styles.relationshipStat, pressed && styles.relationshipPressed]}
        >
          <View style={[styles.relationshipIcon, { backgroundColor: colors.pinkSoft }]}>
            <UsersRound size={20} color={colors.pink} />
          </View>
          <Text style={styles.relationshipLabel}>Customers</Text>
          <Text style={styles.relationshipValue}>
            {customersAvailable && reportReady ? report.customers.total.toLocaleString() : '—'}
          </Text>
          <Text style={styles.relationshipHint}>
            {customersAvailable && reportReady
              ? `${report.customers.active.toLocaleString()} active`
              : 'Not downloaded'}
          </Text>
        </Pressable>
        <View style={styles.relationshipDivider} />
        <Pressable
          accessibilityLabel={`${vendorsAvailable && reportReady ? report.vendors.total : 'No'} vendors. Open vendors`}
          accessibilityRole="button"
          accessibilityState={{ disabled: !vendorsAvailable }}
          disabled={!vendorsAvailable}
          onPress={() => router.push('/crm/vendors' as Href)}
          style={({ pressed }) => [styles.relationshipStat, pressed && styles.relationshipPressed]}
        >
          <View style={[styles.relationshipIcon, { backgroundColor: colors.orangeSoft }]}>
            <Store size={20} color={colors.orange} />
          </View>
          <Text style={styles.relationshipLabel}>Vendors</Text>
          <Text style={styles.relationshipValue}>
            {vendorsAvailable && reportReady ? report.vendors.total.toLocaleString() : '—'}
          </Text>
          <Text style={styles.relationshipHint}>
            {vendorsAvailable && reportReady
              ? `${report.vendors.active.toLocaleString()} active`
              : 'Not downloaded'}
          </Text>
        </Pressable>
      </View>

      <View style={styles.sectionHeading}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Quotation follow-up
        </Text>
        {quotationsAvailable ? (
          <Pressable
            accessibilityLabel="Open quotations"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => router.push('/documents/quotations')}
          >
            <Text style={styles.sectionLink}>View quotations</Text>
          </Pressable>
        ) : (
          <Text style={styles.sectionHint}>Not downloaded</Text>
        )}
      </View>
      {quotationsAvailable && reportReady ? (
        <View style={styles.quotationCard}>
          <View style={styles.quotationHero}>
            <View style={styles.quotationHeroCopy}>
              <Text style={styles.quotationEyebrow}>OPEN QUOTATION VALUE</Text>
              <Text
                adjustsFontSizeToFit
                minimumFontScale={0.68}
                numberOfLines={1}
                style={styles.quotationValue}
              >
                {money(report.quotations.openValue)}
              </Text>
              <Text style={styles.quotationSubtext}>
                {report.quotations.openCount.toLocaleString()} draft or awaiting response
              </Text>
            </View>
            <View style={styles.quotationIcon}>
              <FileText size={22} color={colors.primary} />
            </View>
          </View>
          <View style={styles.followupGrid}>
            <View style={styles.followupStat}>
              <Text style={styles.followupValue}>{report.quotations.total.toLocaleString()}</Text>
              <Text style={styles.followupLabel}>All quotes</Text>
            </View>
            <View style={styles.followupDivider} />
            <View style={styles.followupStat}>
              <Text style={[styles.followupValue, { color: colors.primary }]}>
                {report.quotations.awaitingResponse.toLocaleString()}
              </Text>
              <Text style={styles.followupLabel}>Awaiting reply</Text>
            </View>
            <View style={styles.followupDivider} />
            <View style={styles.followupStat}>
              <Text
                style={[
                  styles.followupValue,
                  report.quotations.expired > 0 && { color: colors.danger },
                ]}
              >
                {report.quotations.expired.toLocaleString()}
              </Text>
              <Text style={styles.followupLabel}>Expired</Text>
            </View>
          </View>
          {statusEntries.length ? (
            <View style={styles.statusArea}>
              <Text style={styles.statusTitle}>Status mix</Text>
              <View style={styles.statusChips}>
                {statusEntries.map(([status, count]) => (
                  <View key={status} style={styles.statusChip}>
                    <View
                      style={[
                        styles.statusDot,
                        status === 'accepted' || status === 'converted'
                          ? { backgroundColor: colors.secondary }
                          : status === 'expired' || status === 'rejected'
                            ? { backgroundColor: colors.danger }
                            : status === 'sent'
                              ? { backgroundColor: colors.primary }
                              : { backgroundColor: colors.warning },
                      ]}
                    />
                    <Text style={styles.statusChipText}>{statusLabels[status]}</Text>
                    <Text style={styles.statusChipCount}>{count.toLocaleString()}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.unavailableCard}>
          <FileText size={22} color={colors.inkMuted} />
          <View style={styles.flex}>
            <Text style={styles.unavailableTitle}>Quotation insight is unavailable</Text>
            <Text style={styles.unavailableText}>
              Quotations are not included in the mobile records allowed for this account.
            </Text>
          </View>
        </View>
      )}

      <View style={styles.sectionHeading}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Largest outstanding
        </Text>
        <Text style={styles.sectionHint}>Collection priority</Text>
      </View>
      <View style={styles.customerList}>
        {customersAvailable && reportReady && report.topOutstandingCustomers.length ? (
          report.topOutstandingCustomers.map((customer, index) => (
            <Pressable
              accessibilityLabel={`${customer.name}, outstanding ${money(customer.amount)}. Open customer`}
              accessibilityRole="button"
              key={customer.syncUuid}
              onPress={() =>
                router.push({
                  pathname: '/crm/[kind]/edit',
                  params: { kind: 'customers', syncUuid: customer.syncUuid },
                })
              }
              style={({ pressed }) => [
                styles.customerRow,
                index < report.topOutstandingCustomers.length - 1 && styles.customerDivider,
                pressed && styles.customerPressed,
              ]}
            >
              <View style={styles.customerRank}>
                <Text style={styles.customerRankText}>{index + 1}</Text>
              </View>
              <View style={styles.customerCopy}>
                <View style={styles.customerTitleRow}>
                  <Text numberOfLines={1} style={styles.customerName}>
                    {customer.name}
                  </Text>
                  <Text
                    adjustsFontSizeToFit
                    minimumFontScale={0.7}
                    numberOfLines={1}
                    style={styles.customerAmount}
                  >
                    {money(customer.amount)}
                  </Text>
                </View>
                <View style={styles.balanceTrack}>
                  <View
                    style={[
                      styles.balanceFill,
                      {
                        width: `${topOutstandingBalance > 0 ? Math.max((customer.amount / topOutstandingBalance) * 100, 5) : 0}%`,
                      },
                    ]}
                  />
                </View>
              </View>
              <ChevronRight size={17} color={colors.inkMuted} />
            </Pressable>
          ))
        ) : (
          <View style={styles.customerEmpty}>
            <Target size={24} color={colors.secondary} />
            <View style={styles.flex}>
              <Text style={styles.customerEmptyTitle}>
                {customersAvailable
                  ? 'No customer balances to collect'
                  : 'Customer data unavailable'}
              </Text>
              <Text style={styles.customerEmptyText}>
                {customersAvailable
                  ? 'No positive outstanding customer balance is saved on this device.'
                  : 'Customer records are not included in this account’s mobile sync.'}
              </Text>
            </View>
          </View>
        )}
      </View>

      <View style={styles.sectionHeading}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Top customers by spend
        </Text>
        <Text style={styles.sectionHint}>Retention priority</Text>
      </View>
      <View style={styles.customerList}>
        {customersAvailable && reportReady && report.topCustomersBySpend.length ? (
          report.topCustomersBySpend.map((customer, index) => (
            <Pressable
              accessibilityLabel={`${customer.name}, total spend ${money(customer.amount)}. Open customer`}
              accessibilityRole="button"
              key={customer.syncUuid}
              onPress={() =>
                router.push({
                  pathname: '/crm/[kind]/edit',
                  params: { kind: 'customers', syncUuid: customer.syncUuid },
                })
              }
              style={({ pressed }) => [
                styles.customerRow,
                index < report.topCustomersBySpend.length - 1 && styles.customerDivider,
                pressed && styles.customerPressed,
              ]}
            >
              <View style={[styles.customerRank, styles.spendRank]}>
                <Text style={[styles.customerRankText, styles.spendRankText]}>{index + 1}</Text>
              </View>
              <View style={styles.customerCopy}>
                <View style={styles.customerTitleRow}>
                  <Text numberOfLines={1} style={styles.customerName}>
                    {customer.name}
                  </Text>
                  <Text
                    adjustsFontSizeToFit
                    minimumFontScale={0.7}
                    numberOfLines={1}
                    style={styles.customerAmount}
                  >
                    {money(customer.amount)}
                  </Text>
                </View>
                <View style={styles.balanceTrack}>
                  <View
                    style={[
                      styles.balanceFill,
                      styles.spendFill,
                      {
                        width: `${topSpend > 0 ? Math.max((customer.amount / topSpend) * 100, 5) : 0}%`,
                      },
                    ]}
                  />
                </View>
              </View>
              <ChevronRight size={17} color={colors.inkMuted} />
            </Pressable>
          ))
        ) : (
          <View style={styles.customerEmpty}>
            <TrendingUp size={24} color={colors.secondary} />
            <View style={styles.flex}>
              <Text style={styles.customerEmptyTitle}>
                {customersAvailable ? 'No customer spend recorded' : 'Customer data unavailable'}
              </Text>
              <Text style={styles.customerEmptyText}>
                {customersAvailable
                  ? 'No positive historical customer spend is saved on this device.'
                  : 'Customer records are not included in this account’s mobile sync.'}
              </Text>
            </View>
          </View>
        )}
      </View>

      <View style={styles.sectionHeading}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Web CRM insights
        </Text>
        <Text style={styles.sectionHint}>Online only</Text>
      </View>
      <View style={styles.webCard}>
        <View style={styles.webHeader}>
          <View style={styles.webIcon}>
            <BriefcaseBusiness size={21} color={colors.primary} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.webTitle}>Advanced CRM reporting</Text>
            <Text style={styles.webText}>
              These live workflows are available in Ballie web and are not downloaded to this
              device.
            </Text>
          </View>
        </View>
        <View style={styles.webItems}>
          <View style={styles.webItem}>
            <BarChart3 size={17} color={colors.inkMuted} />
            <Text style={styles.webItemText}>Sales pipeline</Text>
          </View>
          <View style={styles.webItem}>
            <Target size={17} color={colors.inkMuted} />
            <Text style={styles.webItemText}>Lead funnel</Text>
          </View>
          <View style={styles.webItem}>
            <Clock3 size={17} color={colors.inkMuted} />
            <Text style={styles.webItemText}>Activity workload</Text>
          </View>
        </View>
      </View>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingBottom: 46 },
    flex: { flex: 1, minWidth: 0 },
    headerAction: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 15,
      backgroundColor: colors.primarySoft,
    },
    loadingCard: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 300,
      marginTop: 22,
      padding: 28,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    errorIcon: {
      width: 58,
      height: 58,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 19,
      backgroundColor: colors.dangerSoft,
    },
    loadingTitle: {
      color: colors.ink,
      fontSize: 18,
      fontWeight: '900',
      textAlign: 'center',
      marginTop: 15,
    },
    loadingText: {
      color: colors.inkMuted,
      fontSize: 11,
      lineHeight: 17,
      textAlign: 'center',
      marginTop: 6,
    },
    retryButton: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      marginTop: 17,
      paddingHorizontal: 18,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
    retryText: { color: colors.white, fontSize: 11, fontWeight: '900' },
    notice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 4,
      padding: 12,
      borderRadius: radius.md,
      backgroundColor: colors.warningSoft,
    },
    errorNotice: { backgroundColor: colors.dangerSoft },
    noticeTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
    noticeText: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 2 },
    sourceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      marginTop: 12,
      marginBottom: 9,
      paddingHorizontal: 2,
    },
    sourceDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.secondary },
    sourceText: { color: colors.inkMuted, fontSize: 9, fontWeight: '700' },
    netCard: {
      minHeight: 188,
      overflow: 'hidden',
      padding: 20,
      borderRadius: radius.lg,
      ...shadow.card,
    },
    netGlow: {
      position: 'absolute',
      right: -48,
      top: -72,
      width: 190,
      height: 190,
      borderRadius: 95,
      backgroundColor: 'rgba(255,255,255,0.10)',
    },
    netTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
    netEyebrow: {
      color: 'rgba(255,255,255,0.72)',
      fontSize: 8,
      fontWeight: '900',
      letterSpacing: 1,
    },
    netLabel: { color: colors.white, fontSize: 12, fontWeight: '800', marginTop: 5 },
    netIcon: {
      width: 42,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: 'rgba(255,255,255,0.15)',
    },
    netValue: { color: colors.white, fontSize: 34, fontWeight: '900', marginTop: 18 },
    netCaption: {
      maxWidth: '88%',
      color: 'rgba(255,255,255,0.78)',
      fontSize: 10,
      lineHeight: 15,
      marginTop: 8,
    },
    positionGrid: { flexDirection: 'row', gap: 12, marginTop: 12 },
    positionCard: {
      flex: 1,
      minWidth: 0,
      minHeight: 137,
      padding: 14,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    positionIcon: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
    },
    positionLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '800', marginTop: 10 },
    positionValue: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 3 },
    positionHint: { color: colors.inkMuted, fontSize: 8, lineHeight: 12, marginTop: 5 },
    sectionHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 24,
      marginBottom: 10,
    },
    sectionTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' },
    sectionHint: { color: colors.inkMuted, fontSize: 9 },
    sectionLink: { color: colors.primary, fontSize: 9, fontWeight: '900' },
    relationshipCard: {
      minHeight: 126,
      flexDirection: 'row',
      overflow: 'hidden',
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    relationshipStat: { flex: 1, minWidth: 0, padding: 15 },
    relationshipPressed: { backgroundColor: colors.primarySoft },
    relationshipDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.border },
    relationshipIcon: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
    },
    relationshipLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '800', marginTop: 8 },
    relationshipValue: { color: colors.ink, fontSize: 20, fontWeight: '900', marginTop: 1 },
    relationshipHint: { color: colors.inkMuted, fontSize: 8, marginTop: 2 },
    quotationCard: {
      overflow: 'hidden',
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    quotationHero: {
      minHeight: 114,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 16,
      backgroundColor: colors.primarySoft,
    },
    quotationHeroCopy: { flex: 1, minWidth: 0 },
    quotationEyebrow: { color: colors.primary, fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
    quotationValue: { color: colors.ink, fontSize: 25, fontWeight: '900', marginTop: 5 },
    quotationSubtext: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 4 },
    quotationIcon: {
      width: 47,
      height: 47,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 15,
      backgroundColor: colors.surface,
    },
    followupGrid: {
      minHeight: 82,
      flexDirection: 'row',
      alignItems: 'stretch',
      paddingVertical: 10,
    },
    followupStat: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
    followupDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.border },
    followupValue: { color: colors.ink, fontSize: 16, fontWeight: '900' },
    followupLabel: { color: colors.inkMuted, fontSize: 7, fontWeight: '700', marginTop: 4 },
    statusArea: {
      paddingHorizontal: 14,
      paddingTop: 12,
      paddingBottom: 15,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    statusTitle: { color: colors.ink, fontSize: 10, fontWeight: '900', marginBottom: 9 },
    statusChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
    statusChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 30,
      paddingHorizontal: 9,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.pill,
      backgroundColor: colors.canvas,
    },
    statusDot: { width: 6, height: 6, borderRadius: 3 },
    statusChipText: { color: colors.inkMuted, fontSize: 8, fontWeight: '700' },
    statusChipCount: { color: colors.ink, fontSize: 9, fontWeight: '900' },
    unavailableCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 15,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    unavailableTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
    unavailableText: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 3 },
    customerList: {
      overflow: 'hidden',
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    customerRow: {
      minHeight: 74,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 13,
      paddingVertical: 10,
    },
    customerDivider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    customerPressed: { backgroundColor: colors.primarySoft },
    customerRank: {
      width: 31,
      height: 31,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.pinkSoft,
    },
    customerRankText: { color: colors.pink, fontSize: 10, fontWeight: '900' },
    spendRank: { backgroundColor: colors.secondarySoft },
    spendRankText: { color: colors.secondary },
    customerCopy: { flex: 1, minWidth: 0 },
    customerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    customerName: { flex: 1, color: colors.ink, fontSize: 11, fontWeight: '900' },
    customerAmount: { maxWidth: '45%', color: colors.ink, fontSize: 11, fontWeight: '900' },
    balanceTrack: {
      height: 4,
      overflow: 'hidden',
      marginTop: 8,
      borderRadius: 2,
      backgroundColor: colors.primarySoft,
    },
    balanceFill: { height: '100%', borderRadius: 2, backgroundColor: colors.primary },
    spendFill: { backgroundColor: colors.secondary },
    customerEmpty: {
      minHeight: 86,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 15,
    },
    customerEmptyTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
    customerEmptyText: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 3 },
    webCard: {
      padding: 15,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    webHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 11 },
    webIcon: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
    },
    webTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    webText: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 3 },
    webItems: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
    webItem: {
      flexGrow: 1,
      flexBasis: '29%',
      minWidth: 88,
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 8,
      paddingVertical: 11,
      borderRadius: radius.md,
      backgroundColor: colors.canvas,
    },
    webItemText: { color: colors.inkMuted, fontSize: 8, fontWeight: '800', textAlign: 'center' },
    pressed: { opacity: 0.78, transform: [{ scale: 0.98 }] },
    iconPressed: { opacity: 0.6 },
  });
