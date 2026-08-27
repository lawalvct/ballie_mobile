import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { AlertCircle, CalendarClock, ChevronRight, FileText, Plus, RefreshCw, Search } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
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

import { getApiErrorMessage } from '@/api/client';
import { fetchVouchers, type VoucherListItem } from '@/api/vouchers';
import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type StatusFilter = 'all' | 'draft' | 'posted';

function voucherSearchText(voucher: VoucherListItem): string {
  return [
    voucher.voucher_number,
    voucher.voucher_type_name,
    voucher.voucher_type_code,
    voucher.reference_number,
    voucher.narration,
  ].filter(Boolean).join(' ').toLocaleLowerCase();
}

export function VoucherListScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '\u20A6';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const hasFocused = useRef(false);

  const voucherQuery = useQuery({
    queryKey: ['accounting-vouchers', session?.tenant.slug],
    queryFn: () => fetchVouchers(session!.tenant.slug),
    enabled: Boolean(session),
  });
  const { refetch } = voucherQuery;

  useFocusEffect(useCallback(() => {
    if (hasFocused.current) void refetch();
    hasFocused.current = true;
  }, [refetch]));

  const vouchers = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return (voucherQuery.data?.vouchers ?? []).filter((voucher) => {
      if (statusFilter !== 'all' && voucher.status.toLocaleLowerCase() !== statusFilter) return false;
      return !needle || voucherSearchText(voucher).includes(needle);
    });
  }, [search, statusFilter, voucherQuery.data?.vouchers]);

  const statistics = voucherQuery.data?.statistics;
  const money = (value: number | string | undefined) => `${currency}${Number(value ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const hasFilters = Boolean(search.trim()) || statusFilter !== 'all';

  const listHeader = (
    <View>
      <AppHeader
        back
        title="Vouchers"
        subtitle={`${statistics?.total_vouchers ?? voucherQuery.data?.pagination.total ?? 0} accounting vouchers`}
        action={(
          <Pressable accessibilityLabel="Create voucher" onPress={() => router.push('/accounting/vouchers/create')} style={styles.add}>
            <Plus size={22} color={colors.white} />
          </Pressable>
        )}
      />

      {voucherQuery.isError ? (
        <View style={styles.errorNotice}>
          <AlertCircle size={19} color={colors.danger} />
          <View style={styles.flex}>
            <Text style={styles.errorTitle}>Vouchers could not be loaded</Text>
            <Text style={styles.errorText}>{getApiErrorMessage(voucherQuery.error)}</Text>
          </View>
          <Pressable accessibilityLabel="Retry loading vouchers" hitSlop={10} onPress={() => void voucherQuery.refetch()}>
            <RefreshCw size={19} color={colors.primary} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.stats}>
        <View style={[styles.stat, styles.totalStat]}><Text style={styles.statLabel}>All vouchers</Text><Text style={styles.statValue}>{statistics?.total_vouchers ?? 0}</Text></View>
        <View style={[styles.stat, styles.postedStat]}><Text style={styles.statLabel}>Posted</Text><Text style={styles.statValue}>{statistics?.posted_vouchers ?? 0}</Text></View>
        <View style={[styles.stat, styles.draftStat]}><Text style={styles.statLabel}>Draft</Text><Text style={styles.statValue}>{statistics?.draft_vouchers ?? 0}</Text></View>
        <View style={[styles.stat, styles.amountStat]}><Text style={styles.statLabel}>Total amount</Text><Text numberOfLines={1} adjustsFontSizeToFit style={styles.statMoney}>{money(statistics?.total_amount)}</Text></View>
      </View>

      <View style={styles.search}>
        <Search size={18} color={colors.inkMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search number, type, reference or narration"
          placeholderTextColor={colors.inkMuted}
          style={styles.searchInput}
        />
        {search ? <Pressable accessibilityLabel="Clear voucher search" onPress={() => setSearch('')}><Text style={styles.clear}>Clear</Text></Pressable> : null}
      </View>

      <View style={styles.filterHeading}>
        <Text style={styles.filterLabel}>Status</Text>
        {hasFilters ? <Pressable onPress={() => { setSearch(''); setStatusFilter('all'); }}><Text style={styles.clearFilters}>Clear filters</Text></Pressable> : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {(['all', 'draft', 'posted'] as StatusFilter[]).map((status) => (
          <Pressable key={status} onPress={() => setStatusFilter(status)} style={[styles.filter, statusFilter === status && styles.filterSelected]}>
            <Text style={[styles.filterText, statusFilter === status && styles.filterTextSelected]}>{status === 'all' ? 'All statuses' : status.charAt(0).toUpperCase() + status.slice(1)}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.resultsHeader}>
        <Text style={styles.resultsTitle}>{vouchers.length} result{vouchers.length === 1 ? '' : 's'}</Text>
        {voucherQuery.isFetching && !voucherQuery.isLoading ? <Text style={styles.refreshing}>Refreshing...</Text> : null}
      </View>
    </View>
  );

  return (
    <Screen scroll={false}>
      <FlatList
        data={vouchers}
        keyExtractor={(voucher) => String(voucher.id)}
        contentContainerStyle={vouchers.length ? styles.list : styles.emptyList}
        ListHeaderComponent={listHeader}
        refreshControl={(
          <RefreshControl
            refreshing={voucherQuery.isRefetching && !voucherQuery.isLoading}
            onRefresh={() => void voucherQuery.refetch()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        )}
        renderItem={({ item }) => {
          const posted = item.status.toLocaleLowerCase() === 'posted';
          const detail = item.narration || item.reference_number || 'No narration or reference';
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`View voucher ${item.voucher_number || item.id}`}
              onPress={() => router.push({ pathname: '/accounting/vouchers/[id]', params: { id: String(item.id) } })}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
              <View style={[styles.icon, posted && styles.postedIcon]}><FileText size={21} color={posted ? colors.secondary : colors.primary} /></View>
              <View style={styles.flex}>
                <View style={styles.rowTitleLine}>
                  <Text numberOfLines={1} style={styles.number}>{item.voucher_number || `Voucher ${item.id}`}</Text>
                  <View style={[styles.statusBadge, posted && styles.postedBadge]}><Text style={[styles.statusText, posted && styles.postedText]}>{item.status.toUpperCase()}</Text></View>
                </View>
                <Text numberOfLines={1} style={styles.type}>{item.voucher_type_name || item.voucher_type_code || 'Voucher'}</Text>
                <Text numberOfLines={1} style={styles.detail}>{detail}</Text>
                <Text style={styles.meta}>{String(item.voucher_date ?? '').slice(0, 10) || 'No date'} · {money(item.total_amount)}</Text>
              </View>
              <ChevronRight size={18} color={colors.inkMuted} />
            </Pressable>
          );
        }}
        ListEmptyComponent={voucherQuery.isLoading ? (
          <View style={styles.empty}><ActivityIndicator size="large" color={colors.primary} /><Text style={styles.emptyText}>Loading vouchers...</Text></View>
        ) : (
          <View style={styles.empty}>
            <CalendarClock size={38} color={colors.primary} />
            <Text style={styles.emptyTitle}>{hasFilters ? 'No matching vouchers' : 'No vouchers yet'}</Text>
            <Text style={styles.emptyText}>{hasFilters ? 'Try clearing the search or status filter.' : 'Create a journal, payment, receipt, contra, credit note or debit note.'}</Text>
          </View>
        )}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  flex: { flex: 1 },
  add: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: colors.secondary },
  list: { paddingBottom: 42, gap: 10 },
  emptyList: { flexGrow: 1, paddingBottom: 60 },
  errorNotice: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginTop: 3, borderRadius: radius.md, backgroundColor: colors.dangerSoft },
  errorTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  errorText: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 2 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 13 },
  stat: { width: '48%', minHeight: 78, justifyContent: 'center', padding: 12, borderRadius: radius.md },
  totalStat: { backgroundColor: colors.primarySoft },
  postedStat: { backgroundColor: colors.secondarySoft },
  draftStat: { backgroundColor: colors.warningSoft },
  amountStat: { backgroundColor: colors.orangeSoft },
  statLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '700' },
  statValue: { color: colors.ink, fontSize: 22, fontWeight: '900', marginTop: 7 },
  statMoney: { color: colors.ink, fontSize: 15, fontWeight: '900', marginTop: 9 },
  search: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 14, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  searchInput: { flex: 1, color: colors.ink, fontSize: 13 },
  clear: { color: colors.primary, fontSize: 10, fontWeight: '900' },
  filterHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  filterLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 13, marginBottom: 7 },
  clearFilters: { color: colors.primary, fontSize: 9, fontWeight: '900', marginBottom: 7 },
  filters: { gap: 7, paddingBottom: 1 },
  filter: { paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, backgroundColor: colors.surface },
  filterSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  filterText: { color: colors.inkMuted, fontSize: 10, fontWeight: '700' },
  filterTextSelected: { color: colors.white },
  resultsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 20, marginBottom: 2 },
  resultsTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  refreshing: { color: colors.primary, fontSize: 9, fontWeight: '800' },
  row: { minHeight: 116, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card },
  rowPressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  icon: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: colors.primarySoft },
  postedIcon: { backgroundColor: colors.secondarySoft },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  number: { flex: 1, color: colors.ink, fontSize: 14, fontWeight: '900' },
  type: { color: colors.ink, fontSize: 11, fontWeight: '700', marginTop: 4 },
  detail: { color: colors.inkMuted, fontSize: 9, marginTop: 4 },
  meta: { color: colors.inkMuted, fontSize: 9, fontWeight: '700', marginTop: 5 },
  statusBadge: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.warningSoft },
  statusText: { color: colors.warningInk, fontSize: 7, fontWeight: '900' },
  postedBadge: { backgroundColor: colors.secondarySoft },
  postedText: { color: colors.secondary },
  empty: { alignItems: 'center', paddingVertical: 70, paddingHorizontal: 28 },
  emptyTitle: { color: colors.ink, fontSize: 18, fontWeight: '900', textAlign: 'center', marginTop: 12 },
  emptyText: { color: colors.inkMuted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6 },
});
