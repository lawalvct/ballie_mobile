import { router, useFocusEffect } from 'expo-router';
import {
  ArrowLeftRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Factory,
  FileClock,
  PackageMinus,
  Plus,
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

import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { listRecords, type LocalRecord } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import {
  isCalendarDate,
  stockJournalDate,
  stockJournalEntryType,
  stockJournalMatches,
  stockJournalNumber,
  stockJournalStats,
  stockJournalStatus,
  stockJournalTypeLabel,
  type StockJournalListContext,
  type StockJournalStatusFilter,
  type StockJournalTypeFilter,
} from '@/features/inventory/stock-journal-list';
import { recordName } from '@/features/records/record-config';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type JournalItem = { name: string; searchText: string };
type JournalDisplayContext = StockJournalListContext & { items: JournalItem[] };

const typeFilters: { value: StockJournalTypeFilter; label: string }[] = [
  { value: 'all', label: 'All types' },
  { value: 'adjustment', label: 'Adjustment' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'consumption', label: 'Consumption' },
  { value: 'production', label: 'Production' },
];
const statusFilters: { value: StockJournalStatusFilter; label: string }[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'draft', label: 'Draft' },
  { value: 'posted', label: 'Posted' },
];

function relationKey(record: LocalRecord): string | null {
  const value = record.serverId ?? record.data.id;
  return value == null || String(value).trim() === '' ? null : String(value);
}

function scalarText(...values: unknown[]): string {
  return values
    .filter((value) => value != null && ['string', 'number'].includes(typeof value))
    .map(String)
    .join(' ');
}

export function StockJournalScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const syncStatus = useSyncStore((state) => state.status);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const [records, setRecords] = useState<LocalRecord[]>([]);
  const [journalItems, setJournalItems] = useState<LocalRecord[]>([]);
  const [products, setProducts] = useState<LocalRecord[]>([]);
  const [locations, setLocations] = useState<LocalRecord[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<StockJournalTypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StockJournalStatusFilter>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const canCreate = bootstrap?.sync.pushable_tables.includes('stock_journal_entries') === true;

  const load = useCallback(async () => {
    if (!scopeKey) return;
    const [entries, items, savedProducts, savedLocations] = await Promise.all([
      listRecords(scopeKey, 'stock_journal_entries', '', 3000),
      listRecords(scopeKey, 'stock_journal_entry_items', '', 10000),
      listRecords(scopeKey, 'products', '', 5000),
      listRecords(scopeKey, 'stock_locations', '', 500),
    ]);
    setRecords(entries);
    setJournalItems(items);
    setProducts(savedProducts);
    setLocations(savedLocations);
  }, [scopeKey]);

  useFocusEffect(useCallback(() => void load(), [load]));
  useEffect(
    () =>
      useSyncStore.subscribe((state, previous) => {
        if (previous.status === 'syncing' && state.status !== 'syncing') void load();
      }),
    [load],
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await sync();
    } catch {
      // The sync store exposes the error while cached journals remain usable.
    } finally {
      await load();
      setRefreshing(false);
    }
  }, [load, sync]);

  const contexts = useMemo(() => {
    const productsByServerId = new Map<string, LocalRecord>();
    const productsBySyncUuid = new Map<string, LocalRecord>();
    products.forEach((product) => {
      productsBySyncUuid.set(product.syncUuid, product);
      const id = relationKey(product);
      if (id) productsByServerId.set(id, product);
    });
    const locationNames = new Map<string, string>();
    locations.forEach((location) => {
      const name = String(location.data.name ?? 'Stock location');
      locationNames.set(location.syncUuid, name);
      const id = relationKey(location);
      if (id) locationNames.set(id, name);
    });
    const childItems = new Map<string, Record<string, unknown>[]>();
    journalItems.forEach((item) => {
      const parentId = String(item.data.stock_journal_entry_id ?? '');
      if (!parentId) return;
      childItems.set(parentId, [...(childItems.get(parentId) ?? []), item.data]);
    });

    return new Map(
      records.map((record) => {
        const inlineItems = Array.isArray(record.data.items)
          ? (record.data.items as Record<string, unknown>[])
          : [];
        const serverId = relationKey(record);
        const sourceItems = inlineItems.length
          ? inlineItems
          : serverId
            ? (childItems.get(serverId) ?? [])
            : [];
        const items = sourceItems.map<JournalItem>((item) => {
          const product =
            productsBySyncUuid.get(String(item.product_sync_uuid ?? '')) ??
            productsByServerId.get(String(item.product_id ?? ''));
          const fallbackName = String(
            item.product_name ?? item.name ?? item.remarks ?? 'Product item',
          );
          const name = recordName('products', product?.data ?? { name: fallbackName });
          return {
            name,
            searchText: scalarText(
              name,
              item.product_name,
              item.name,
              item.remarks,
              item.batch_number,
              item.movement_type,
              item.quantity,
              item.unit_snapshot,
              product?.data.name,
              product?.data.sku,
              product?.data.barcode,
              product?.data.brand,
            ),
          };
        });
        const fromLocation =
          locationNames.get(String(record.data.from_stock_location_sync_uuid ?? '')) ??
          locationNames.get(String(record.data.from_stock_location_id ?? '')) ??
          String(record.data.from_stock_location_name ?? '');
        const toLocation =
          locationNames.get(String(record.data.to_stock_location_sync_uuid ?? '')) ??
          locationNames.get(String(record.data.to_stock_location_id ?? '')) ??
          String(record.data.to_stock_location_name ?? '');
        const context: JournalDisplayContext = {
          items,
          itemCount: items.length,
          itemNames: items.map((item) => item.name),
          itemSearchText: items.map((item) => item.searchText).join(' '),
          ...(fromLocation ? { fromLocation } : {}),
          ...(toLocation ? { toLocation } : {}),
        };
        return [record.syncUuid, context] as const;
      }),
    );
  }, [journalItems, locations, products, records]);

  const filteredRecords = useMemo(
    () =>
      records.filter((record) =>
        stockJournalMatches(
          record,
          contexts.get(record.syncUuid) ?? {
            itemCount: 0,
            itemNames: [],
            itemSearchText: '',
          },
          { search, type: typeFilter, status: statusFilter, dateFrom, dateTo },
        ),
      ),
    [contexts, dateFrom, dateTo, records, search, statusFilter, typeFilter],
  );
  const stats = useMemo(() => stockJournalStats(records), [records]);
  const activeFilterCount = [
    typeFilter !== 'all',
    statusFilter !== 'all',
    Boolean(dateFrom),
    Boolean(dateTo),
  ].filter(Boolean).length;
  const invalidDate =
    (Boolean(dateFrom) && !isCalendarDate(dateFrom)) ||
    (Boolean(dateTo) && !isCalendarDate(dateTo));
  const reversedDateRange = isCalendarDate(dateFrom) && isCalendarDate(dateTo) && dateFrom > dateTo;
  const hasActiveSearch = Boolean(search.trim()) || activeFilterCount > 0;
  const clearFilters = () => {
    setTypeFilter('all');
    setStatusFilter('all');
    setDateFrom('');
    setDateTo('');
  };
  const clearAll = () => {
    setSearch('');
    clearFilters();
  };

  const listHeader = (
    <View>
      <AppHeader
        back
        title="Stock journal"
        subtitle={`${stats.total} stock movement entr${stats.total === 1 ? 'y' : 'ies'}`}
        action={
          canCreate ? (
            <Pressable
              accessibilityLabel="Create stock journal entry"
              accessibilityRole="button"
              onPress={() => router.push('/stock-journal/edit')}
              style={({ pressed }) => [styles.add, pressed && styles.pressed]}
            >
              <Plus size={22} color={colors.white} />
            </Pressable>
          ) : undefined
        }
      />

      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <View style={[styles.statIcon, styles.totalIcon]}>
            <ClipboardList size={18} color={colors.primary} />
          </View>
          <Text style={styles.statValue}>{stats.total}</Text>
          <Text style={styles.statLabel}>Total entries</Text>
        </View>
        <View style={styles.statCard}>
          <View style={[styles.statIcon, styles.draftIcon]}>
            <FileClock size={18} color={colors.warning} />
          </View>
          <Text style={styles.statValue}>{stats.draft}</Text>
          <Text style={styles.statLabel}>Draft</Text>
        </View>
        <View style={styles.statCard}>
          <View style={[styles.statIcon, styles.postedIcon]}>
            <CheckCircle2 size={18} color={colors.secondary} />
          </View>
          <Text style={styles.statValue}>{stats.posted}</Text>
          <Text style={styles.statLabel}>Posted</Text>
        </View>
        <View style={styles.statCard}>
          <View style={[styles.statIcon, styles.monthIcon]}>
            <CalendarDays size={18} color={colors.orange} />
          </View>
          <Text style={styles.statValue}>{stats.thisMonth}</Text>
          <Text style={styles.statLabel}>This month</Text>
        </View>
      </View>

      <View style={styles.search}>
        <Search size={18} color={colors.inkMuted} />
        <TextInput
          accessibilityLabel="Search stock journal entries"
          autoCapitalize="none"
          onChangeText={setSearch}
          placeholder="Search number, reference, product, SKU or batch"
          placeholderTextColor={colors.inkMuted}
          returnKeyType="search"
          style={styles.searchInput}
          value={search}
        />
        {search ? (
          <Pressable
            accessibilityLabel="Clear stock journal search"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setSearch('')}
          >
            <Text style={styles.clearText}>Clear</Text>
          </Pressable>
        ) : null}
      </View>

      <Pressable
        accessibilityLabel={`Stock journal filters${activeFilterCount ? `, ${activeFilterCount} active` : ''}`}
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
              : 'Entry type, status and journal date'}
          </Text>
        </View>
        {activeFilterCount ? (
          <View style={styles.filterCount}>
            <Text style={styles.filterCountText}>{activeFilterCount}</Text>
          </View>
        ) : null}
        {filtersExpanded ? (
          <ChevronUp size={18} color={colors.primary} />
        ) : (
          <ChevronDown size={18} color={colors.inkMuted} />
        )}
      </Pressable>

      {filtersExpanded ? (
        <View style={styles.filtersCard}>
          <Text style={styles.filterLabel}>Entry type</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterChips}
          >
            {typeFilters.map((filter) => (
              <Pressable
                key={filter.value}
                accessibilityRole="button"
                accessibilityState={{ selected: typeFilter === filter.value }}
                onPress={() => setTypeFilter(filter.value)}
                style={({ pressed }) => [
                  styles.filterChip,
                  typeFilter === filter.value && styles.filterChipSelected,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    typeFilter === filter.value && styles.filterChipTextSelected,
                  ]}
                >
                  {filter.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <Text style={styles.filterLabel}>Status</Text>
          <View style={styles.filterChips}>
            {statusFilters.map((filter) => (
              <Pressable
                key={filter.value}
                accessibilityRole="button"
                accessibilityState={{ selected: statusFilter === filter.value }}
                onPress={() => setStatusFilter(filter.value)}
                style={({ pressed }) => [
                  styles.filterChip,
                  statusFilter === filter.value && styles.filterChipSelected,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    statusFilter === filter.value && styles.filterChipTextSelected,
                  ]}
                >
                  {filter.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.dateHeader}>
            <Text style={styles.filterLabel}>Journal date</Text>
            {activeFilterCount ? (
              <Pressable accessibilityRole="button" hitSlop={8} onPress={clearFilters}>
                <Text style={styles.clearFilters}>Clear filters</Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.dateFields}>
            <View style={styles.dateField}>
              <Text style={styles.dateLabel}>From</Text>
              <TextInput
                accessibilityLabel="Stock journal date from"
                autoCapitalize="none"
                maxLength={10}
                onChangeText={setDateFrom}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.inkMuted}
                style={styles.dateInput}
                value={dateFrom}
              />
            </View>
            <View style={styles.dateField}>
              <Text style={styles.dateLabel}>To</Text>
              <TextInput
                accessibilityLabel="Stock journal date to"
                autoCapitalize="none"
                maxLength={10}
                onChangeText={setDateTo}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.inkMuted}
                style={styles.dateInput}
                value={dateTo}
              />
            </View>
          </View>
          {invalidDate || reversedDateRange ? (
            <Text style={styles.dateError}>
              {reversedDateRange
                ? 'The from date must be before the to date.'
                : 'Use YYYY-MM-DD for completed dates.'}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={styles.resultsHeader}>
        <Text style={styles.resultsTitle}>
          {filteredRecords.length} result{filteredRecords.length === 1 ? '' : 's'}
        </Text>
        {refreshing || syncStatus === 'syncing' ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <Text style={styles.resultsMeta}>Available offline</Text>
        )}
      </View>
    </View>
  );

  return (
    <Screen scroll={false}>
      <FlatList
        contentContainerStyle={filteredRecords.length ? styles.list : styles.emptyList}
        data={filteredRecords}
        keyExtractor={(item) => item.syncUuid}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={listHeader}
        refreshControl={
          <RefreshControl
            colors={[colors.primary]}
            onRefresh={() => void refresh()}
            refreshing={refreshing}
            tintColor={colors.primary}
          />
        }
        renderItem={({ item }) => {
          const type = stockJournalEntryType(item);
          const status = stockJournalStatus(item);
          const context = contexts.get(item.syncUuid);
          const itemNames = context?.itemNames ?? [];
          const itemSummary = itemNames.length
            ? `${itemNames.slice(0, 2).join(', ')}${itemNames.length > 2 ? ` +${itemNames.length - 2}` : ''}`
            : 'Item details not cached';
          const reference = String(item.data.reference_number ?? item.data.narration ?? '').trim();
          const route =
            type === 'transfer' && context?.fromLocation && context.toLocation
              ? `${context.fromLocation} → ${context.toLocation}`
              : '';
          const EntryIcon =
            type === 'transfer'
              ? ArrowLeftRight
              : type === 'production'
                ? Factory
                : type === 'consumption'
                  ? PackageMinus
                  : ClipboardList;
          return (
            <Pressable
              accessibilityLabel={`Open ${stockJournalNumber(item)}, ${stockJournalTypeLabel(type)}`}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: '/stock-journal/edit',
                  params: { syncUuid: item.syncUuid },
                })
              }
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View
                style={[
                  styles.rowIcon,
                  type === 'production' && styles.productionRowIcon,
                  type === 'consumption' && styles.consumptionRowIcon,
                ]}
              >
                <EntryIcon
                  size={21}
                  color={
                    type === 'production'
                      ? colors.secondary
                      : type === 'consumption'
                        ? colors.orange
                        : colors.primary
                  }
                />
              </View>
              <View style={styles.flex}>
                <View style={styles.rowTitleLine}>
                  <Text numberOfLines={1} style={styles.rowTitle}>
                    {stockJournalNumber(item)}
                  </Text>
                  <View
                    style={[
                      styles.statusBadge,
                      status === 'posted' ? styles.postedBadge : styles.draftBadge,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        status === 'posted' ? styles.postedText : styles.draftText,
                      ]}
                    >
                      {status}
                    </Text>
                  </View>
                </View>
                <Text style={styles.rowMeta}>
                  {stockJournalTypeLabel(type)} {'\u00B7'} {stockJournalDate(item) || 'No date'}
                </Text>
                <View style={styles.itemLine}>
                  <ClipboardList size={13} color={colors.inkMuted} />
                  <Text numberOfLines={1} style={styles.itemText}>
                    {context?.itemCount ?? 0} item{context?.itemCount === 1 ? '' : 's'} {'\u00B7'}{' '}
                    {itemSummary}
                  </Text>
                </View>
                {route || reference ? (
                  <Text numberOfLines={1} style={styles.detailText}>
                    {route || reference}
                  </Text>
                ) : null}
              </View>
              <ChevronRight size={18} color={colors.inkMuted} />
              <View style={styles.syncCorner}>
                <SyncStatusBadge status={item.syncStatus} />
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <ClipboardList size={28} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>
              {records.length ? 'No matching journals' : 'No stock journal entries'}
            </Text>
            <Text style={styles.emptyText}>
              {records.length
                ? 'Try another product, journal number, date or filter.'
                : 'Create an adjustment, transfer, consumption or production entry—even offline.'}
            </Text>
            {records.length && hasActiveSearch ? (
              <Pressable
                accessibilityRole="button"
                onPress={clearAll}
                style={({ pressed }) => [styles.emptyAction, pressed && styles.pressed]}
              >
                <Text style={styles.emptyActionText}>Clear search and filters</Text>
              </Pressable>
            ) : null}
          </View>
        }
        showsVerticalScrollIndicator={false}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: { flex: 1, minWidth: 0 },
    pressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
    add: {
      width: 44,
      height: 44,
      borderRadius: 15,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      ...shadow.card,
    },
    statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
    statCard: {
      width: '48%',
      flexGrow: 1,
      minHeight: 104,
      padding: 13,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    statIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      marginBottom: 8,
    },
    totalIcon: { backgroundColor: colors.primarySoft },
    draftIcon: { backgroundColor: colors.warningSoft },
    postedIcon: { backgroundColor: colors.secondarySoft },
    monthIcon: { backgroundColor: colors.orangeSoft },
    statValue: { color: colors.ink, fontSize: 21, fontWeight: '900' },
    statLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '700', marginTop: 2 },
    search: {
      minHeight: 50,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      marginTop: 16,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    searchInput: { flex: 1, color: colors.ink, fontSize: 12, paddingVertical: 12 },
    clearText: { color: colors.primary, fontSize: 10, fontWeight: '800' },
    filterToggle: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 10,
      padding: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    filterToggleIcon: {
      width: 37,
      height: 37,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    filterToggleTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' },
    filterToggleText: { color: colors.inkMuted, fontSize: 9, marginTop: 3 },
    filterCount: {
      minWidth: 24,
      height: 24,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
    filterCountText: { color: colors.white, fontSize: 9, fontWeight: '900' },
    filtersCard: {
      marginTop: 8,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    filterLabel: { color: colors.ink, fontSize: 10, fontWeight: '800', marginBottom: 8 },
    filterChips: { flexDirection: 'row', gap: 7, paddingBottom: 13 },
    filterChip: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.pill,
      backgroundColor: colors.canvas,
    },
    filterChipSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    filterChipText: { color: colors.inkMuted, fontSize: 9, fontWeight: '700' },
    filterChipTextSelected: { color: colors.primary, fontWeight: '900' },
    dateHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    clearFilters: { color: colors.primary, fontSize: 9, fontWeight: '800' },
    dateFields: { flexDirection: 'row', gap: 10 },
    dateField: { flex: 1 },
    dateLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '700', marginBottom: 5 },
    dateInput: {
      height: 43,
      paddingHorizontal: 11,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.sm,
      backgroundColor: colors.canvas,
      color: colors.ink,
      fontSize: 11,
    },
    dateError: { color: colors.danger, fontSize: 9, marginTop: 8 },
    resultsHeader: {
      minHeight: 45,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 13,
    },
    resultsTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
    resultsMeta: { color: colors.inkMuted, fontSize: 9 },
    list: { gap: 10, paddingBottom: 42 },
    emptyList: { flexGrow: 1, paddingBottom: 42 },
    row: {
      minHeight: 116,
      position: 'relative',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 14,
      paddingTop: 17,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    syncCorner: { position: 'absolute', top: 7, right: 7, zIndex: 1 },
    rowIcon: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: colors.primarySoft,
    },
    productionRowIcon: { backgroundColor: colors.secondarySoft },
    consumptionRowIcon: { backgroundColor: colors.orangeSoft },
    rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingRight: 17 },
    rowTitle: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '900' },
    statusBadge: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: radius.pill },
    draftBadge: { backgroundColor: colors.warningSoft },
    postedBadge: { backgroundColor: colors.secondarySoft },
    statusText: { fontSize: 8, fontWeight: '900', textTransform: 'uppercase' },
    draftText: { color: colors.warningInk },
    postedText: { color: colors.secondary },
    rowMeta: { color: colors.inkMuted, fontSize: 10, marginTop: 4 },
    itemLine: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 7 },
    itemText: { flex: 1, color: colors.ink, fontSize: 10, fontWeight: '600' },
    detailText: { color: colors.inkMuted, fontSize: 9, marginTop: 4 },
    empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 26 },
    emptyIcon: {
      width: 60,
      height: 60,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 20,
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 13 },
    emptyText: {
      color: colors.inkMuted,
      textAlign: 'center',
      fontSize: 11,
      lineHeight: 17,
      marginTop: 6,
    },
    emptyAction: {
      marginTop: 14,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    emptyActionText: { color: colors.primary, fontSize: 10, fontWeight: '800' },
  });
