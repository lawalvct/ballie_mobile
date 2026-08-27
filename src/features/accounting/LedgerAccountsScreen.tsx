import { useQuery } from '@tanstack/react-query';
import { router, type Href, useFocusEffect } from 'expo-router';
import { AlertCircle, BookOpen, ChevronRight, Plus, RefreshCw, Search } from 'lucide-react-native';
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

function amount(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function balanceSide(account: LedgerAccount): 'DR' | 'CR' {
  const normalDebit = account.account_type === 'asset' || account.account_type === 'expense';
  return (amount(account.current_balance) >= 0) === normalDebit ? 'DR' : 'CR';
}

function typeLabel(type: TypeFilter): string {
  if (type === 'all') return 'All types';
  return type.charAt(0).toUpperCase() + type.slice(1);
}

export function LedgerAccountsScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const syncStatus = useSyncStore((state) => state.status);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '\u20A6';
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');

  const accountsQuery = useQuery({
    queryKey: ['cached-ledger-accounts', scopeKey],
    queryFn: () => loadCachedLedgerAccounts(scopeKey!),
    enabled: Boolean(scopeKey),
  });
  const { refetch } = accountsQuery;

  useFocusEffect(useCallback(() => {
    void refetch();
  }, [refetch]));
  useEffect(() => useSyncStore.subscribe((state, previous) => {
    if (previous.status === 'syncing' && state.status !== 'syncing') void refetch();
  }), [refetch]);

  const refresh = useCallback(async () => {
    await sync();
    await refetch();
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
      return [account.code, account.name, account.description, account.account_group?.name, account.parent?.name]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase()
        .includes(needle);
    });
  }, [accountsData?.ledger_accounts, search, statusFilter, typeFilter]);

  const statistics = accountsData?.statistics;
  const hasFilters = Boolean(search.trim()) || typeFilter !== 'all' || statusFilter !== 'active';
  const money = (value: number | string | undefined) => `${currency}${Math.abs(amount(value)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const listHeader = (
    <View>
      <AppHeader
        back
        title="Chart of Accounts"
        subtitle={`${statistics?.total_accounts ?? 0} ledger accounts`}
        action={<Pressable accessibilityLabel="Create ledger account" onPress={() => router.push('/accounting/accounts?mode=create' as Href)} style={styles.add}><Plus size={22} color={colors.white} /></Pressable>}
      />

      <LedgerOfflineNotice ready={cached?.ready === true} lastSyncedAt={cached?.lastSyncedAt ?? null} />

      {accountsQuery.isError ? (
        <View style={styles.errorNotice}>
          <AlertCircle size={19} color={colors.danger} />
          <View style={styles.flex}><Text style={styles.errorTitle}>Saved accounts could not be read</Text><Text style={styles.errorText}>{accountsQuery.error instanceof Error ? accountsQuery.error.message : 'Try reopening the screen.'}</Text></View>
          <Pressable accessibilityLabel="Retry loading accounts" hitSlop={10} onPress={() => void refetch()}><RefreshCw size={19} color={colors.primary} /></Pressable>
        </View>
      ) : null}

      <View style={styles.stats}>
        <View style={[styles.stat, styles.totalStat]}><Text style={styles.statLabel}>All accounts</Text><Text style={styles.statValue}>{statistics?.total_accounts ?? 0}</Text></View>
        <View style={[styles.stat, styles.activeStat]}><Text style={styles.statLabel}>Active accounts</Text><Text style={styles.statValue}>{statistics?.active_accounts ?? 0}</Text></View>
      </View>

      <View style={styles.search}>
        <Search size={18} color={colors.inkMuted} />
        <TextInput value={search} onChangeText={setSearch} placeholder="Search account name, code or group" placeholderTextColor={colors.inkMuted} style={styles.searchInput} />
        {search ? <Pressable accessibilityLabel="Clear account search" onPress={() => setSearch('')}><Text style={styles.clear}>Clear</Text></Pressable> : null}
      </View>

      <View style={styles.filterHeading}><Text style={styles.filterLabel}>Account type</Text>{hasFilters ? <Pressable onPress={() => { setSearch(''); setTypeFilter('all'); setStatusFilter('active'); }}><Text style={styles.clearFilters}>Clear filters</Text></Pressable> : null}</View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {accountTypes.map((type) => <Pressable key={type} onPress={() => setTypeFilter(type)} style={[styles.filter, typeFilter === type && styles.filterSelected]}><Text style={[styles.filterText, typeFilter === type && styles.filterTextSelected]}>{typeLabel(type)}</Text></Pressable>)}
      </ScrollView>

      <Text style={styles.filterLabel}>Status</Text>
      <View style={styles.filters}>
        {(['active', 'inactive', 'all'] as StatusFilter[]).map((status) => <Pressable key={status} onPress={() => setStatusFilter(status)} style={[styles.filter, statusFilter === status && styles.filterSelected]}><Text style={[styles.filterText, statusFilter === status && styles.filterTextSelected]}>{status === 'all' ? 'All statuses' : status.charAt(0).toUpperCase() + status.slice(1)}</Text></Pressable>)}
      </View>

      <View style={styles.resultsHeader}><Text style={styles.resultsTitle}>{accounts.length} account{accounts.length === 1 ? '' : 's'}</Text>{syncStatus === 'syncing' || (accountsQuery.isFetching && !accountsQuery.isLoading) ? <Text style={styles.refreshing}>Refreshing...</Text> : null}</View>
    </View>
  );

  return (
    <Screen scroll={false}>
      <FlatList
        data={accounts}
        keyExtractor={(account) => String(account.id)}
        contentContainerStyle={accounts.length ? styles.list : styles.emptyList}
        ListHeaderComponent={listHeader}
        refreshControl={<RefreshControl refreshing={syncStatus === 'syncing' || (accountsQuery.isRefetching && !accountsQuery.isLoading)} onRefresh={() => void refresh()} tintColor={colors.primary} colors={[colors.primary]} />}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View ledger account ${item.name}`}
            onPress={() => router.push(`/accounting/accounts?id=${encodeURIComponent(String(item.id))}` as Href)}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
            <View style={styles.icon}><Text style={styles.iconText}>{item.code.slice(0, 2).toUpperCase()}</Text></View>
            <View style={styles.flex}>
              <View style={styles.rowTitleLine}><Text numberOfLines={1} style={styles.accountName}>{item.name}</Text>{!item.is_active ? <View style={styles.inactiveBadge}><Text style={styles.inactiveText}>INACTIVE</Text></View> : null}</View>
              <Text numberOfLines={1} style={styles.accountMeta}>{item.code} · {item.account_type_label || typeLabel(item.account_type)}</Text>
              <Text numberOfLines={1} style={styles.groupName}>{item.account_group?.name || 'No account group'}{item.parent ? ` · Under ${item.parent.name}` : ''}</Text>
            </View>
            <View style={styles.balanceBlock}><Text numberOfLines={1} adjustsFontSizeToFit style={styles.balance}>{money(item.current_balance)}</Text><Text style={styles.balanceSide}>{balanceSide(item)}</Text></View>
            <ChevronRight size={17} color={colors.inkMuted} />
          </Pressable>
        )}
        ListEmptyComponent={accountsQuery.isLoading ? <View style={styles.empty}><ActivityIndicator size="large" color={colors.primary} /><Text style={styles.emptyText}>Reading saved accounts...</Text></View> : <View style={styles.empty}><BookOpen size={38} color={colors.primary} /><Text style={styles.emptyTitle}>{hasFilters ? 'No matching accounts' : cached?.ready ? 'No ledger accounts yet' : 'No accounts saved yet'}</Text><Text style={styles.emptyText}>{hasFilters ? 'Try clearing the search or filters.' : cached?.ready ? 'Create an account to start building your chart of accounts.' : 'Connect and sync once to make the chart of accounts available offline.'}</Text></View>}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  flex: { flex: 1 },
  add: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: colors.primary },
  list: { paddingBottom: 42, gap: 10 },
  emptyList: { flexGrow: 1, paddingBottom: 60 },
  errorNotice: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginTop: 3, borderRadius: radius.md, backgroundColor: colors.dangerSoft },
  errorTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  errorText: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 2 },
  stats: { flexDirection: 'row', gap: 10, marginTop: 13 },
  stat: { flex: 1, minHeight: 80, justifyContent: 'center', padding: 13, borderRadius: radius.md },
  totalStat: { backgroundColor: colors.primarySoft },
  activeStat: { backgroundColor: colors.secondarySoft },
  statLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '700' },
  statValue: { color: colors.ink, fontSize: 23, fontWeight: '900', marginTop: 7 },
  search: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 14, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  searchInput: { flex: 1, color: colors.ink, fontSize: 13 },
  clear: { color: colors.primary, fontSize: 10, fontWeight: '900' },
  filterHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  filterLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 13, marginBottom: 7 },
  clearFilters: { color: colors.primary, fontSize: 9, fontWeight: '900', marginBottom: 7 },
  filters: { flexDirection: 'row', gap: 7, paddingBottom: 1 },
  filter: { paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, backgroundColor: colors.surface },
  filterSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  filterText: { color: colors.inkMuted, fontSize: 10, fontWeight: '700' },
  filterTextSelected: { color: colors.white },
  resultsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 20, marginBottom: 2 },
  resultsTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  refreshing: { color: colors.primary, fontSize: 9, fontWeight: '800' },
  row: { minHeight: 108, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13, borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card },
  rowPressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  icon: { width: 43, height: 43, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.primarySoft },
  iconText: { color: colors.primary, fontSize: 13, fontWeight: '900' },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  accountName: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '900' },
  accountMeta: { color: colors.ink, fontSize: 10, fontWeight: '700', marginTop: 4 },
  groupName: { color: colors.inkMuted, fontSize: 9, marginTop: 4 },
  inactiveBadge: { paddingHorizontal: 6, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.dangerSoft },
  inactiveText: { color: colors.danger, fontSize: 6, fontWeight: '900' },
  balanceBlock: { maxWidth: 90, alignItems: 'flex-end' },
  balance: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  balanceSide: { color: colors.inkMuted, fontSize: 8, fontWeight: '800', marginTop: 3 },
  empty: { alignItems: 'center', paddingVertical: 70, paddingHorizontal: 28 },
  emptyTitle: { color: colors.ink, fontSize: 18, fontWeight: '900', textAlign: 'center', marginTop: 12 },
  emptyText: { color: colors.inkMuted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6 },
});
