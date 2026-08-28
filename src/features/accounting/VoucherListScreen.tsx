import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import {
  AlertCircle,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileText,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react-native';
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

type VoucherTypeFilter = {
  id: string;
  label: string;
};

function voucherSearchText(voucher: VoucherListItem): string {
  return [
    voucher.voucher_number,
    voucher.voucher_type_name,
    voucher.voucher_type_code,
    voucher.reference_number,
    voucher.narration,
  ]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase();
}

function numericAmount(value: number | string | undefined): number | null {
  if (value == null || String(value).trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

export function VoucherListScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const syncStatus = useSyncStore((state) => state.status);
  const currency =
    bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '\u20A6';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [voucherTypeFilter, setVoucherTypeFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const hasFocused = useRef(false);

  const voucherQuery = useQuery({
    queryKey: ['accounting-vouchers', session?.tenant.slug],
    queryFn: () => fetchVouchers(session!.tenant.slug),
    enabled: Boolean(session),
  });
  const { refetch } = voucherQuery;

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  useFocusEffect(
    useCallback(() => {
      if (hasFocused.current) void refetch();
      hasFocused.current = true;
    }, [refetch]),
  );

  const voucherTypeFilters = useMemo<VoucherTypeFilter[]>(() => {
    const uniqueTypes = new Map<string, VoucherTypeFilter>();
    for (const voucher of voucherQuery.data?.vouchers ?? []) {
      const id = String(voucher.voucher_type_id);
      if (!uniqueTypes.has(id)) {
        uniqueTypes.set(id, {
          id,
          label: voucher.voucher_type_name || voucher.voucher_type_code || `Type ${id}`,
        });
      }
    }
    return [...uniqueTypes.values()].sort((left, right) => left.label.localeCompare(right.label));
  }, [voucherQuery.data?.vouchers]);

  const vouchers = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return (voucherQuery.data?.vouchers ?? []).filter((voucher) => {
      if (statusFilter !== 'all' && voucher.status.toLocaleLowerCase() !== statusFilter)
        return false;
      if (voucherTypeFilter !== 'all' && String(voucher.voucher_type_id) !== voucherTypeFilter)
        return false;
      const voucherDate = String(voucher.voucher_date ?? '').slice(0, 10);
      if (isCalendarDate(dateFrom) && voucherDate < dateFrom) return false;
      if (isCalendarDate(dateTo) && voucherDate > dateTo) return false;
      return !needle || voucherSearchText(voucher).includes(needle);
    });
  }, [dateFrom, dateTo, search, statusFilter, voucherQuery.data?.vouchers, voucherTypeFilter]);

  const statistics = voucherQuery.data?.statistics;
  const money = (value: number | string | undefined) => {
    const amount = numericAmount(value);
    return amount == null
      ? '—'
      : `${currency}${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  };
  const activeFilterCount = [
    statusFilter !== 'all',
    voucherTypeFilter !== 'all',
    Boolean(dateFrom),
    Boolean(dateTo),
  ].filter(Boolean).length;
  const invalidDateFrom = Boolean(dateFrom) && !isCalendarDate(dateFrom);
  const invalidDateTo = Boolean(dateTo) && !isCalendarDate(dateTo);
  const reversedDateRange = isCalendarDate(dateFrom) && isCalendarDate(dateTo) && dateFrom > dateTo;
  const dateFilterError =
    invalidDateFrom || invalidDateTo
      ? 'Use YYYY-MM-DD for each completed date.'
      : reversedDateRange
        ? 'The from date must be before the to date.'
        : null;
  const hasFilters = Boolean(search.trim()) || activeFilterCount > 0;
  const clearFilters = () => {
    setStatusFilter('all');
    setVoucherTypeFilter('all');
    setDateFrom('');
    setDateTo('');
  };
  const hasOwnerRole = [bootstrap?.user.role, session?.user.role].some(
    (role) => String(role ?? '').toLocaleLowerCase() === 'owner',
  );
  const canManageVouchers =
    hasOwnerRole || bootstrap?.permissions.includes('accounting.vouchers.manage') === true;
  const canCreateVoucher = canManageVouchers && syncStatus !== 'offline';
  const totalVouchers = statistics?.total_vouchers ?? voucherQuery.data?.pagination.total;

  const listHeader = (
    <View>
      <AppHeader
        back
        title="Vouchers"
        subtitle={
          totalVouchers == null ? 'Accounting vouchers' : `${totalVouchers} accounting vouchers`
        }
        action={
          canCreateVoucher ? (
            <Pressable
              accessibilityLabel="Create voucher"
              accessibilityRole="button"
              onPress={() => router.push('/accounting/vouchers/create')}
              style={({ pressed }) => [styles.add, pressed && styles.pressed]}
            >
              <Plus size={22} color={colors.white} />
            </Pressable>
          ) : undefined
        }
      />

      {voucherQuery.isError && voucherQuery.data && syncStatus !== 'offline' ? (
        <View style={styles.errorNotice}>
          <AlertCircle size={19} color={colors.danger} />
          <View style={styles.flex}>
            <Text style={styles.errorTitle}>Vouchers could not be refreshed</Text>
            <Text style={styles.errorText}>
              {getApiErrorMessage(voucherQuery.error)} Showing the previous results.
            </Text>
          </View>
          <Pressable
            accessibilityLabel="Retry loading vouchers"
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => void voucherQuery.refetch()}
            style={({ pressed }) => pressed && styles.iconPressed}
          >
            <RefreshCw size={19} color={colors.primary} />
          </Pressable>
        </View>
      ) : null}

      {syncStatus === 'offline' && voucherQuery.data ? (
        <View style={styles.offlineNotice}>
          <AlertCircle size={19} color={colors.warning} />
          <View style={styles.flex}>
            <Text style={styles.errorTitle}>Working offline</Text>
            <Text style={styles.errorText}>
              Showing the last voucher records loaded from the company server.
            </Text>
          </View>
        </View>
      ) : null}

      <View style={styles.stats}>
        <View style={styles.amountStat}>
          <View style={styles.amountStatIcon}>
            <FileText size={19} color={colors.secondary} />
          </View>
          <Text style={styles.statLabel}>Total amount</Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
            style={styles.statMoney}
          >
            {money(statistics?.total_amount)}
          </Text>
        </View>
        <View style={styles.countStats}>
          <View style={styles.totalCountStat}>
            <View style={[styles.countDot, styles.totalDot]} />
            <Text style={styles.countLabel}>All vouchers</Text>
            <Text style={styles.countValue}>{statistics?.total_vouchers ?? '—'}</Text>
          </View>
          <View style={styles.countDivider} />
          <View style={styles.statusCounts}>
            <View style={styles.statusCountStat}>
              <View style={[styles.countDot, styles.postedDot]} />
              <Text style={styles.countLabel}>Posted</Text>
              <Text style={styles.statusCountValue}>{statistics?.posted_vouchers ?? '—'}</Text>
            </View>
            <View style={styles.statusCountDivider} />
            <View style={styles.statusCountStat}>
              <View style={[styles.countDot, styles.draftDot]} />
              <Text style={styles.countLabel}>Draft</Text>
              <Text style={styles.statusCountValue}>{statistics?.draft_vouchers ?? '—'}</Text>
            </View>
          </View>
        </View>
      </View>

      <View style={styles.search}>
        <Search size={18} color={colors.inkMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          accessibilityLabel="Search vouchers"
          autoCapitalize="none"
          placeholder="Search number, type, reference or narration"
          placeholderTextColor={colors.inkMuted}
          returnKeyType="search"
          style={styles.searchInput}
        />
        {search ? (
          <Pressable
            accessibilityLabel="Clear voucher search"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setSearch('')}
            style={({ pressed }) => pressed && styles.iconPressed}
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
              : 'Type, status and voucher date'}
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
          <Text style={styles.filterLabel}>Voucher type</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filters}
          >
            {[{ id: 'all', label: 'All types' }, ...voucherTypeFilters].map((type) => (
              <Pressable
                key={type.id}
                accessibilityLabel={`Filter by ${type.label}`}
                accessibilityRole="button"
                accessibilityState={{ selected: voucherTypeFilter === type.id }}
                onPress={() => setVoucherTypeFilter(type.id)}
                style={({ pressed }) => [
                  styles.filter,
                  voucherTypeFilter === type.id && styles.filterSelected,
                  pressed && styles.filterPressed,
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.filterText,
                    voucherTypeFilter === type.id && styles.filterTextSelected,
                  ]}
                >
                  {type.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <Text style={styles.filterLabel}>Status</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filters}
          >
            {(['all', 'draft', 'posted'] as StatusFilter[]).map((status) => (
              <Pressable
                key={status}
                accessibilityLabel={`Filter by ${status === 'all' ? 'all' : status} vouchers`}
                accessibilityRole="button"
                accessibilityState={{ selected: statusFilter === status }}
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
          </ScrollView>

          <View style={styles.dateHeader}>
            <Text style={styles.filterLabel}>Voucher date</Text>
            {activeFilterCount ? (
              <Pressable
                accessibilityLabel="Clear voucher filters"
                accessibilityRole="button"
                hitSlop={8}
                onPress={clearFilters}
                style={({ pressed }) => pressed && styles.iconPressed}
              >
                <Text style={styles.clearFilters}>Clear filters</Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.dateFilters}>
            <View style={styles.dateField}>
              <Text style={styles.dateLabel}>From</Text>
              <TextInput
                accessibilityLabel="Voucher date from"
                autoCapitalize="none"
                maxLength={10}
                value={dateFrom}
                onChangeText={setDateFrom}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.inkMuted}
                style={styles.dateInput}
              />
            </View>
            <View style={styles.dateField}>
              <Text style={styles.dateLabel}>To</Text>
              <TextInput
                accessibilityLabel="Voucher date to"
                autoCapitalize="none"
                maxLength={10}
                value={dateTo}
                onChangeText={setDateTo}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.inkMuted}
                style={styles.dateInput}
              />
            </View>
          </View>
          {dateFilterError ? (
            <Text accessibilityRole="alert" style={styles.dateError}>
              {dateFilterError}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={styles.resultsHeader}>
        <Text accessibilityRole="header" style={styles.resultsTitle}>
          {vouchers.length} result{vouchers.length === 1 ? '' : 's'}
        </Text>
        {voucherQuery.isFetching && !voucherQuery.isLoading ? (
          <Text style={styles.refreshing}>Refreshing...</Text>
        ) : (
          <Text style={styles.sourceCopy}>
            {syncStatus === 'offline' ? 'Last loaded records' : 'Company records'}
          </Text>
        )}
      </View>
    </View>
  );

  return (
    <Screen scroll={false}>
      <FlatList
        data={vouchers}
        showsVerticalScrollIndicator={false}
        keyExtractor={(voucher) => String(voucher.id)}
        contentContainerStyle={vouchers.length ? styles.list : styles.emptyList}
        ListHeaderComponent={listHeader}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        renderItem={({ item }) => {
          const posted = item.status.toLocaleLowerCase() === 'posted';
          const draft = item.status.toLocaleLowerCase() === 'draft';
          const detail = item.narration || item.reference_number || 'No narration or reference';
          const formattedAmount = money(item.total_amount);
          const voucherDate = String(item.voucher_date ?? '').slice(0, 10) || 'No date';
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`View ${item.voucher_type_name || item.voucher_type_code || 'voucher'} ${item.voucher_number || item.id}, ${item.status}, ${voucherDate}, ${formattedAmount}`}
              onPress={() =>
                router.push({
                  pathname: '/accounting/vouchers/[id]',
                  params: { id: String(item.id) },
                })
              }
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            >
              <View style={[styles.icon, posted && styles.postedIcon]}>
                <FileText size={21} color={posted ? colors.secondary : colors.primary} />
              </View>
              <View style={styles.flex}>
                <View style={styles.rowTitleLine}>
                  <Text numberOfLines={1} style={styles.number}>
                    {item.voucher_number || `Voucher ${item.id}`}
                  </Text>
                  <View
                    style={[
                      styles.statusBadge,
                      posted && styles.postedBadge,
                      !posted && !draft && styles.neutralBadge,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        posted && styles.postedText,
                        !posted && !draft && styles.neutralText,
                      ]}
                    >
                      {item.status.toUpperCase()}
                    </Text>
                  </View>
                </View>
                <Text numberOfLines={1} style={styles.type}>
                  {item.voucher_type_name || item.voucher_type_code || 'Voucher'}
                </Text>
                <Text numberOfLines={1} style={styles.detail}>
                  {detail}
                </Text>
                <View style={styles.metaLine}>
                  <Text style={styles.meta}>{voucherDate}</Text>
                  <Text numberOfLines={1} style={styles.rowAmount}>
                    {formattedAmount}
                  </Text>
                </View>
              </View>
              <ChevronRight size={18} color={colors.inkMuted} />
            </Pressable>
          );
        }}
        ListEmptyComponent={
          voucherQuery.isLoading ? (
            <View style={styles.empty}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.emptyText}>Loading vouchers...</Text>
            </View>
          ) : voucherQuery.isError && !voucherQuery.data ? (
            <View style={styles.empty}>
              <AlertCircle size={38} color={colors.danger} />
              <Text style={styles.emptyTitle}>Vouchers are unavailable</Text>
              <Text style={styles.emptyText}>{getApiErrorMessage(voucherQuery.error)}</Text>
              <Pressable
                accessibilityLabel="Retry loading vouchers"
                accessibilityRole="button"
                onPress={() => void voucherQuery.refetch()}
                style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
              >
                <RefreshCw size={17} color={colors.white} />
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.empty}>
              <CalendarClock size={38} color={colors.primary} />
              <Text style={styles.emptyTitle}>
                {hasFilters ? 'No matching vouchers' : 'No vouchers yet'}
              </Text>
              <Text style={styles.emptyText}>
                {hasFilters
                  ? 'Try clearing the search or advanced filters.'
                  : canCreateVoucher
                    ? 'Create a journal, payment, receipt, contra, credit note or debit note.'
                    : syncStatus === 'offline'
                      ? 'Connect to the internet to load and create vouchers.'
                      : 'No accounting vouchers are available for this company.'}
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
      backgroundColor: colors.secondary,
      ...shadow.card,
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
    offlineNotice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      marginTop: 3,
      borderRadius: radius.md,
      backgroundColor: colors.warningSoft,
    },
    errorTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
    errorText: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 2 },
    stats: {
      minHeight: 120,
      flexDirection: 'row',
      marginTop: 14,
      overflow: 'hidden',
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    amountStat: {
      width: '54%',
      minWidth: 0,
      justifyContent: 'center',
      padding: 15,
      borderRightWidth: StyleSheet.hairlineWidth,
      borderRightColor: colors.border,
    },
    amountStatIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.secondarySoft,
    },
    statLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '700', marginTop: 9 },
    statMoney: { color: colors.ink, fontSize: 20, fontWeight: '900', marginTop: 3 },
    countStats: { flex: 1, minWidth: 0, paddingVertical: 9 },
    totalCountStat: { flex: 1, minHeight: 0, justifyContent: 'center', paddingHorizontal: 13 },
    countDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
    statusCounts: { flex: 1, minHeight: 0, flexDirection: 'row' },
    statusCountStat: { flex: 1, minWidth: 0, justifyContent: 'center', paddingHorizontal: 9 },
    statusCountDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.border },
    countDot: { width: 6, height: 6, borderRadius: 3, marginBottom: 3 },
    totalDot: { backgroundColor: colors.primary },
    postedDot: { backgroundColor: colors.secondary },
    draftDot: { backgroundColor: colors.orange },
    countLabel: { color: colors.inkMuted, fontSize: 8, fontWeight: '700' },
    countValue: { color: colors.ink, fontSize: 18, fontWeight: '900', marginTop: 1 },
    statusCountValue: { color: colors.ink, fontSize: 15, fontWeight: '900', marginTop: 1 },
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
    filters: { gap: 7, paddingBottom: 1 },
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
    dateHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
    dateFilters: { flexDirection: 'row', gap: 9 },
    dateField: { flex: 1 },
    dateLabel: { color: colors.inkMuted, fontSize: 8, fontWeight: '700', marginBottom: 4 },
    dateInput: {
      minHeight: 42,
      paddingHorizontal: 11,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      color: colors.ink,
      fontSize: 11,
    },
    dateError: { color: colors.danger, fontSize: 9, fontWeight: '700', marginTop: 7 },
    resultsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 20,
      marginBottom: 2,
    },
    resultsTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
    refreshing: { color: colors.primary, fontSize: 9, fontWeight: '800' },
    sourceCopy: { color: colors.inkMuted, fontSize: 9 },
    row: {
      minHeight: 96,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 13,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    rowPressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
    icon: {
      width: 42,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
    },
    postedIcon: { backgroundColor: colors.secondarySoft },
    rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    number: { flex: 1, color: colors.ink, fontSize: 14, fontWeight: '900' },
    type: { color: colors.ink, fontSize: 11, fontWeight: '700', marginTop: 4 },
    detail: { color: colors.inkMuted, fontSize: 9, marginTop: 4 },
    metaLine: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginTop: 5,
    },
    meta: { color: colors.inkMuted, fontSize: 9, fontWeight: '700' },
    rowAmount: { flexShrink: 1, color: colors.ink, fontSize: 10, fontWeight: '900' },
    statusBadge: {
      paddingHorizontal: 7,
      paddingVertical: 4,
      borderRadius: radius.pill,
      backgroundColor: colors.warningSoft,
    },
    statusText: { color: colors.warningInk, fontSize: 7, fontWeight: '900' },
    postedBadge: { backgroundColor: colors.secondarySoft },
    postedText: { color: colors.secondary },
    neutralBadge: { backgroundColor: colors.canvas },
    neutralText: { color: colors.inkMuted },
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
    pressed: { opacity: 0.78, transform: [{ scale: 0.97 }] },
    iconPressed: { opacity: 0.6 },
  });
