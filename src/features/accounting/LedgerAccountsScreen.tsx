import { useQuery } from '@tanstack/react-query';
import { router, type Href, useFocusEffect } from 'expo-router';
import {
  AlertCircle,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import type { LedgerAccount, LedgerAccountType } from '@/api/ledger-accounts';
import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { sessionScopeKey } from '@/database/scope';
import { loadCachedLedgerAccounts } from '@/features/accounting/ledger-account-offline';
import { LedgerOfflineNotice } from '@/features/accounting/LedgerOfflineNotice';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type TypeFilter = 'all' | LedgerAccountType;
type StatusFilter = 'active' | 'inactive' | 'all';

const accountTypes: TypeFilter[] = ['all', 'asset', 'liability', 'equity', 'income', 'expense'];

function amount(value: number | string | null | undefined): number | null {
  if (value == null || (typeof value === 'string' && value.trim() === '')) return null;
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : null;
}

function balanceSide(account: LedgerAccount): 'DR' | 'CR' | null {
  const currentBalance = amount(account.current_balance);
  if (currentBalance == null) return null;
  const normalDebit = account.account_type === 'asset' || account.account_type === 'expense';
  return currentBalance >= 0 === normalDebit ? 'DR' : 'CR';
}

function typeLabel(type: TypeFilter): string {
  if (type === 'all') return 'All types';
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function accountTone(colors: ThemeColors, type: LedgerAccountType) {
  if (type === 'asset') return { color: colors.primary, soft: colors.primarySoft };
  if (type === 'liability') return { color: colors.orange, soft: colors.orangeSoft };
  if (type === 'equity') return { color: colors.pink, soft: colors.pinkSoft };
  if (type === 'income') return { color: colors.secondary, soft: colors.secondarySoft };
  return { color: colors.warning, soft: colors.warningSoft };
}

export function LedgerAccountsScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const syncStatus = useSyncStore((state) => state.status);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const currency =
    bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '\u20A6';
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const accountsQuery = useQuery({
    queryKey: ['cached-ledger-accounts', scopeKey],
    queryFn: () => loadCachedLedgerAccounts(scopeKey!),
    enabled: Boolean(scopeKey),
  });
  const { refetch } = accountsQuery;

  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );
  useEffect(
    () =>
      useSyncStore.subscribe((state, previous) => {
        if (previous.status === 'syncing' && state.status !== 'syncing') void refetch();
      }),
    [refetch],
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await sync();
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch, sync]);

  const cached = accountsQuery.data;
  const accountsData = cached?.data;

  const accounts = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return (accountsData?.ledger_accounts ?? []).filter((account) => {
      if (typeFilter !== 'all' && account.account_type !== typeFilter) return false;
      if (statusFilter === 'active' && !account.is_active) return false;
      if (statusFilter === 'inactive' && account.is_active) return false;
      if (!needle) return true;
      return [
        account.code,
        account.name,
        account.description,
        account.account_group?.name,
        account.parent?.name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase()
        .includes(needle);
    });
  }, [accountsData?.ledger_accounts, search, statusFilter, typeFilter]);

  const statistics = accountsData?.statistics;
  const hasFilters = Boolean(search.trim()) || typeFilter !== 'all' || statusFilter !== 'all';
  const activeFilterCount = [typeFilter !== 'all', statusFilter !== 'all'].filter(Boolean).length;
  const inactiveAccounts =
    statistics == null ? undefined : statistics.total_accounts - statistics.active_accounts;
  const clearFilters = () => {
    setTypeFilter('all');
    setStatusFilter('all');
  };
  const money = (value: number | string | undefined) => {
    const parsed = amount(value);
    return parsed == null
      ? '—'
      : `${currency}${Math.abs(parsed).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const listHeader = (
    <View>
      <AppHeader
        back
        title="Chart of Accounts"
        subtitle={
          statistics
            ? `${statistics.total_accounts} ledger accounts`
            : 'Reading saved ledger accounts'
        }
        action={
          syncStatus !== 'offline' ? (
            <Pressable
              accessibilityLabel="Create ledger account"
              accessibilityRole="button"
              onPress={() => router.push('/accounting/accounts?mode=create' as Href)}
              style={({ pressed }) => [styles.add, pressed && styles.pressed]}
            >
              <Plus size={22} color={colors.white} />
            </Pressable>
          ) : undefined
        }
      />

      <LedgerOfflineNotice
        ready={cached?.ready === true}
        lastSyncedAt={cached?.lastSyncedAt ?? null}
      />

      {accountsQuery.isError && accountsData ? (
        <View style={styles.errorNotice}>
          <AlertCircle size={19} color={colors.danger} />
          <View style={styles.flex}>
            <Text style={styles.errorTitle}>Saved accounts could not be read</Text>
            <Text style={styles.errorText}>
              {accountsQuery.error instanceof Error
                ? accountsQuery.error.message
                : 'Try reopening the screen.'}
            </Text>
          </View>
          <Pressable
            accessibilityLabel="Retry loading accounts"
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => void refetch()}
          >
            <RefreshCw size={19} color={colors.primary} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.stats}>
        <View
          accessibilityLabel={`${statistics?.total_accounts ?? 'Not loaded'} total ledger accounts`}
          style={styles.totalStat}
        >
          <View style={styles.totalStatIcon}>
            <BookOpen size={19} color={colors.primary} />
          </View>
          <Text style={styles.statLabel}>All accounts</Text>
          <Text style={styles.statValue}>{statistics?.total_accounts ?? '—'}</Text>
        </View>
        <View style={styles.countStats}>
          <View
            accessibilityLabel={`${statistics?.active_accounts ?? 'Not loaded'} active ledger accounts`}
            style={styles.countStat}
          >
            <View style={[styles.countDot, styles.activeDot]} />
            <Text style={styles.countLabel}>Active</Text>
            <Text style={styles.countValue}>{statistics?.active_accounts ?? '—'}</Text>
          </View>
          <View style={styles.countDivider} />
          <View
            accessibilityLabel={`${inactiveAccounts ?? 'Not loaded'} inactive ledger accounts`}
            style={styles.countStat}
          >
            <View style={[styles.countDot, styles.inactiveDot]} />
            <Text style={styles.countLabel}>Inactive</Text>
            <Text style={styles.countValue}>{inactiveAccounts ?? '—'}</Text>
          </View>
        </View>
      </View>

      <View style={styles.search}>
        <Search size={18} color={colors.inkMuted} />
        <TextInput
          accessibilityLabel="Search ledger accounts"
          value={search}
          onChangeText={setSearch}
          placeholder="Search account name, code or group"
          placeholderTextColor={colors.inkMuted}
          returnKeyType="search"
          style={styles.searchInput}
        />
        {search ? (
          <Pressable
            accessibilityLabel="Clear account search"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setSearch('')}
          >
            <Text style={styles.clear}>Clear</Text>
          </Pressable>
        ) : null}
      </View>

      <Pressable
        accessibilityLabel={`Filters${activeFilterCount ? `, ${activeFilterCount} active` : ''}`}
        accessibilityRole="button"
        accessibilityState={{ expanded: filtersExpanded }}
        onPress={() => setFiltersExpanded((expanded) => !expanded)}
        style={({ pressed }) => [styles.filterToggle, pressed && styles.pressed]}
      >
        <View style={styles.filterToggleIcon}>
          <SlidersHorizontal size={18} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.filterToggleTitle}>Filters</Text>
          <Text style={styles.filterToggleText}>
            {activeFilterCount
              ? `${activeFilterCount} active filter${activeFilterCount === 1 ? '' : 's'}`
              : 'Account type and status'}
          </Text>
        </View>
        {activeFilterCount ? (
          <View style={styles.activeFilterBadge}>
            <Text style={styles.activeFilterBadgeText}>{activeFilterCount}</Text>
          </View>
        ) : null}
        {filtersExpanded ? (
          <ChevronUp size={18} color={colors.primary} />
        ) : (
          <ChevronDown size={18} color={colors.inkMuted} />
        )}
      </Pressable>

      {filtersExpanded ? (
        <View style={styles.advancedFilters}>
          <View style={styles.filterHeading}>
            <Text style={styles.filterLabel}>Account type</Text>
            {activeFilterCount ? (
              <Pressable
                accessibilityLabel="Clear account filters"
                accessibilityRole="button"
                hitSlop={8}
                onPress={clearFilters}
              >
                <Text style={styles.clearFilters}>Clear filters</Text>
              </Pressable>
            ) : null}
          </View>
          <ScrollView
            accessibilityLabel="Filter by account type"
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filters}
          >
            {accountTypes.map((type) => (
              <Pressable
                accessibilityLabel={`Show ${typeLabel(type).toLocaleLowerCase()}`}
                accessibilityRole="button"
                accessibilityState={{ selected: typeFilter === type }}
                key={type}
                onPress={() => setTypeFilter(type)}
                style={({ pressed }) => [
                  styles.filter,
                  typeFilter === type && styles.filterSelected,
                  pressed && styles.filterPressed,
                ]}
              >
                <Text style={[styles.filterText, typeFilter === type && styles.filterTextSelected]}>
                  {typeLabel(type)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <Text style={styles.filterLabel}>Status</Text>
          <View style={styles.filters}>
            {(['all', 'active', 'inactive'] as StatusFilter[]).map((status) => (
              <Pressable
                accessibilityLabel={`Show ${status === 'all' ? 'all statuses' : `${status} accounts`}`}
                accessibilityRole="button"
                accessibilityState={{ selected: statusFilter === status }}
                key={status}
                onPress={() => setStatusFilter(status)}
                style={({ pressed }) => [
                  styles.filter,
                  statusFilter === status && styles.filterSelected,
                  pressed && styles.filterPressed,
                ]}
              >
                <Text
                  style={[styles.filterText, statusFilter === status && styles.filterTextSelected]}
                >
                  {status === 'all'
                    ? 'All statuses'
                    : status.charAt(0).toUpperCase() + status.slice(1)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.resultsHeader}>
        <Text accessibilityRole="header" style={styles.resultsTitle}>
          {accounts.length} account{accounts.length === 1 ? '' : 's'}
        </Text>
        {syncStatus === 'syncing' || (accountsQuery.isFetching && !accountsQuery.isLoading) ? (
          <Text style={styles.refreshing}>Refreshing...</Text>
        ) : accountsQuery.isLoading ? (
          <Text style={styles.deviceCopy}>Reading saved accounts</Text>
        ) : accountsQuery.isError && !accountsData ? (
          <Text style={styles.deviceCopy}>Saved accounts unavailable</Text>
        ) : cached?.ready ? (
          <Text style={styles.deviceCopy}>Saved on this device</Text>
        ) : (
          <Text style={styles.deviceCopy}>Offline copy not ready</Text>
        )}
      </View>
    </View>
  );

  return (
    <Screen scroll={false}>
      <FlatList
        data={accounts}
        keyExtractor={(account) => String(account.id)}
        contentContainerStyle={accounts.length ? styles.list : styles.emptyList}
        ListHeaderComponent={listHeader}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => {
          const tone = accountTone(colors, item.account_type);
          const side = balanceSide(item);
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`View ledger account ${item.name}, ${money(item.current_balance)}${side ? ` ${side}` : ''}`}
              onPress={() =>
                router.push(
                  `/accounting/accounts?id=${encodeURIComponent(String(item.id))}` as Href,
                )
              }
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            >
              <View style={[styles.icon, { backgroundColor: tone.soft }]}>
                <Text style={[styles.iconText, { color: tone.color }]}>
                  {item.code.slice(0, 2).toUpperCase()}
                </Text>
              </View>
              <View style={styles.flex}>
                <View style={styles.rowTitleLine}>
                  <Text numberOfLines={1} style={styles.accountName}>
                    {item.name}
                  </Text>
                  {!item.is_active ? (
                    <View style={styles.inactiveBadge}>
                      <Text style={styles.inactiveText}>INACTIVE</Text>
                    </View>
                  ) : null}
                </View>
                <Text numberOfLines={1} style={styles.accountMeta}>
                  {item.code} · {item.account_type_label || typeLabel(item.account_type)}
                </Text>
                <Text numberOfLines={1} style={styles.groupName}>
                  {item.account_group?.name || 'No account group'}
                  {item.parent ? ` · Under ${item.parent.name}` : ''}
                </Text>
              </View>
              <View style={styles.balanceBlock}>
                <Text numberOfLines={1} adjustsFontSizeToFit style={styles.balance}>
                  {money(item.current_balance)}
                </Text>
                {side ? <Text style={styles.balanceSide}>{side}</Text> : null}
              </View>
              <ChevronRight size={17} color={colors.inkMuted} />
            </Pressable>
          );
        }}
        ListEmptyComponent={
          accountsQuery.isLoading ? (
            <View style={styles.empty}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.emptyText}>Reading saved accounts...</Text>
            </View>
          ) : accountsQuery.isError && !accountsData ? (
            <View style={styles.empty}>
              <AlertCircle size={38} color={colors.danger} />
              <Text style={styles.emptyTitle}>Accounts could not be opened</Text>
              <Text style={styles.emptyText}>
                {accountsQuery.error instanceof Error
                  ? accountsQuery.error.message
                  : 'Try reading the saved accounts again.'}
              </Text>
              <Pressable
                accessibilityLabel="Retry reading saved accounts"
                accessibilityRole="button"
                onPress={() => void refetch()}
                style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
              >
                <RefreshCw size={17} color={colors.white} />
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.empty}>
              <BookOpen size={38} color={colors.primary} />
              <Text style={styles.emptyTitle}>
                {hasFilters
                  ? 'No matching accounts'
                  : cached?.ready
                    ? 'No ledger accounts yet'
                    : 'No accounts saved yet'}
              </Text>
              <Text style={styles.emptyText}>
                {hasFilters
                  ? 'Try clearing the search or filters.'
                  : cached?.ready
                    ? 'Create an account to start building your chart of accounts.'
                    : 'Connect and sync once to make the chart of accounts available offline.'}
              </Text>
            </View>
          )
        }
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    add: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 15,
      backgroundColor: colors.primary,
    },
    list: { paddingBottom: 42, gap: 10 },
    emptyList: { flexGrow: 1, paddingBottom: 60 },
    errorNotice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      marginTop: 3,
      borderRadius: radius.md,
      backgroundColor: colors.dangerSoft,
    },
    errorTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
    errorText: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 2 },
    stats: {
      minHeight: 110,
      flexDirection: 'row',
      marginTop: 14,
      overflow: 'hidden',
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    totalStat: {
      width: '56%',
      minWidth: 0,
      justifyContent: 'center',
      padding: 15,
      borderRightWidth: StyleSheet.hairlineWidth,
      borderRightColor: colors.border,
    },
    totalStatIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.primarySoft,
    },
    statLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '700', marginTop: 9 },
    statValue: { color: colors.ink, fontSize: 22, fontWeight: '900', marginTop: 2 },
    countStats: { flex: 1, minWidth: 0, paddingVertical: 9 },
    countStat: { flex: 1, minHeight: 0, justifyContent: 'center', paddingHorizontal: 14 },
    countDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
    countDot: { width: 6, height: 6, borderRadius: 3, marginBottom: 4 },
    activeDot: { backgroundColor: colors.secondary },
    inactiveDot: { backgroundColor: colors.orange },
    countLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '700' },
    countValue: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 1 },
    search: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      marginTop: 14,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    searchInput: { flex: 1, color: colors.ink, fontSize: 13 },
    clear: { color: colors.primary, fontSize: 10, fontWeight: '900' },
    filterToggle: {
      minHeight: 58,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 11,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    filterToggleIcon: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    filterToggleTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    filterToggleText: { color: colors.inkMuted, fontSize: 9, marginTop: 2 },
    activeFilterBadge: {
      minWidth: 22,
      height: 22,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 6,
      borderRadius: 11,
      backgroundColor: colors.primary,
    },
    activeFilterBadgeText: { color: colors.white, fontSize: 9, fontWeight: '900' },
    advancedFilters: {
      marginTop: 8,
      paddingHorizontal: 12,
      paddingBottom: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    filterHeading: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
    },
    filterLabel: {
      color: colors.inkMuted,
      fontSize: 9,
      fontWeight: '800',
      textTransform: 'uppercase',
      letterSpacing: 0.6,
      marginTop: 13,
      marginBottom: 7,
    },
    clearFilters: { color: colors.primary, fontSize: 9, fontWeight: '900', marginBottom: 7 },
    filters: { flexDirection: 'row', gap: 7, paddingBottom: 1 },
    filter: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
    },
    filterSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
    filterPressed: { opacity: 0.74 },
    filterText: { color: colors.inkMuted, fontSize: 10, fontWeight: '700' },
    filterTextSelected: { color: colors.white },
    resultsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 20,
      marginBottom: 2,
    },
    resultsTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
    refreshing: { color: colors.primary, fontSize: 9, fontWeight: '800' },
    deviceCopy: { color: colors.inkMuted, fontSize: 9 },
    row: {
      minHeight: 92,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 11,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    rowPressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
    icon: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
    },
    iconText: { fontSize: 13, fontWeight: '900' },
    rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    accountName: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '900' },
    accountMeta: { color: colors.ink, fontSize: 10, fontWeight: '700', marginTop: 4 },
    groupName: { color: colors.inkMuted, fontSize: 9, marginTop: 4 },
    inactiveBadge: {
      paddingHorizontal: 6,
      paddingVertical: 3,
      borderRadius: radius.pill,
      backgroundColor: colors.dangerSoft,
    },
    inactiveText: { color: colors.danger, fontSize: 6, fontWeight: '900' },
    balanceBlock: { maxWidth: 90, alignItems: 'flex-end' },
    balance: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    balanceSide: { color: colors.inkMuted, fontSize: 8, fontWeight: '800', marginTop: 3 },
    empty: { alignItems: 'center', paddingVertical: 70, paddingHorizontal: 28 },
    emptyTitle: {
      color: colors.ink,
      fontSize: 18,
      fontWeight: '900',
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
    retryButton: {
      minHeight: 42,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      marginTop: 16,
      paddingHorizontal: 17,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
    retryText: { color: colors.white, fontSize: 11, fontWeight: '900' },
    pressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  });
