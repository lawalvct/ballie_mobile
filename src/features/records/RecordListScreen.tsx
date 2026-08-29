import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Package,
  Plus,
  RefreshCw,
  Ruler,
  Search,
  SlidersHorizontal,
  Store,
  Tags,
  UsersRound,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { listAllRecords, type LocalRecord, type LocalSyncStatus } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import {
  isRecordKind,
  recordConfigs,
  recordName,
  type RecordKind,
} from '@/features/records/record-config';
import { canCreateMobileParty } from '@/features/documents/invoice-permissions';
import { productStockDisplay } from '@/features/inventory/product-stock-display';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type RecordStatusFilter = 'all' | 'active' | 'inactive';
type SyncFilter = 'all' | 'synced' | 'queued' | 'attention';
type PartyTypeFilter = 'all' | 'individual' | 'business';

const recordStatusFilters: RecordStatusFilter[] = ['all', 'active', 'inactive'];
const syncFilters: SyncFilter[] = ['all', 'synced', 'queued', 'attention'];
const partyTypeFilters: PartyTypeFilter[] = ['all', 'individual', 'business'];
const syncFilterDots: Record<Exclude<SyncFilter, 'all'>, LocalSyncStatus> = {
  synced: 'synced',
  queued: 'pending',
  attention: 'failed',
};

function primitiveText(value: unknown): string | null {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  return null;
}

function recordNameFromRecord(record: LocalRecord): string {
  const data = record.data;
  const person = [data.first_name, data.last_name].filter(Boolean).join(' ');
  return String(data.company_name || person || data.name || 'Unnamed');
}

function searchText(record: LocalRecord): string {
  return [recordNameFromRecord(record), ...Object.values(record.data)]
    .map(primitiveText)
    .filter((value): value is string => Boolean(value))
    .join(' ')
    .toLocaleLowerCase();
}

function recordIsActive(record: LocalRecord): boolean {
  const rawActive = record.data.is_active;
  if (rawActive === false || rawActive === 0 || rawActive === '0') return false;
  const status = String(record.data.status ?? 'active').toLocaleLowerCase();
  return status !== 'inactive' && status !== 'disabled';
}

function recordNeedsSync(record: LocalRecord): boolean {
  return record.syncStatus !== 'synced';
}

function partyType(kind: RecordKind, record: LocalRecord): Exclude<PartyTypeFilter, 'all'> {
  const explicitType = String(
    kind === 'vendors' ? (record.data.vendor_type ?? '') : (record.data.customer_type ?? ''),
  ).toLocaleLowerCase();
  if (explicitType === 'business' || explicitType === 'company') return 'business';
  if (explicitType === 'individual' || explicitType === 'person') return 'individual';
  return String(record.data.company_name ?? '').trim() ? 'business' : 'individual';
}

function matchesSyncFilter(record: LocalRecord, filter: SyncFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'synced') return record.syncStatus === 'synced';
  if (filter === 'queued') {
    return record.syncStatus === 'pending' || record.syncStatus === 'draft';
  }
  return record.syncStatus === 'failed' || record.syncStatus === 'conflict';
}

function filterLabel(filter: RecordStatusFilter | SyncFilter): string {
  const labels: Record<RecordStatusFilter | SyncFilter, string> = {
    all: 'All',
    active: 'Active',
    inactive: 'Inactive',
    synced: 'Synced',
    queued: 'Queued',
    attention: 'Needs attention',
  };
  return labels[filter];
}

function safeNumber(value: unknown): number | null {
  if (value == null || String(value).trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function rowDetails(kind: RecordKind, record: LocalRecord): string {
  const { data } = record;
  if (kind === 'customers' || kind === 'vendors') {
    const contacts = [data.email, data.phone].map(primitiveText).filter(Boolean);
    if (contacts.length) return contacts.join(' · ');
    return String(data.city || data.address_line1 || 'No contact details');
  }
  if (kind === 'products') {
    const identifiers = [
      data.sku ? `SKU ${String(data.sku)}` : null,
      data.barcode ? `Barcode ${String(data.barcode)}` : null,
    ].filter(Boolean);
    return identifiers.join(' · ') || String(data.description || 'No product details');
  }
  if (kind === 'units') {
    const type = data.is_base_unit === false ? 'Derived unit' : 'Base unit';
    return [type, data.symbol ? String(data.symbol) : null, data.description ? String(data.description) : null]
      .filter(Boolean)
      .join(' · ');
  }
  return String(data.description || 'No category details');
}

export function RecordListScreen({ kindOverride }: { kindOverride?: RecordKind } = {}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const { kind: rawKind } = useLocalSearchParams<{ kind: string }>();
  const kind: RecordKind =
    kindOverride ?? (isRecordKind(rawKind ?? '') ? (rawKind as RecordKind) : 'customers');
  const config = recordConfigs[kind];
  const editPathname = config.module === 'crm' ? '/crm/[kind]/edit' : '/inventory/[kind]/edit';
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const syncStatus = useSyncStore((state) => state.status);
  const syncError = useSyncStore((state) => state.error);
  const lastSyncedAt = useSyncStore((state) => state.lastSyncedAt);
  const [search, setSearch] = useState('');
  const [partyTypeFilter, setPartyTypeFilter] = useState<PartyTypeFilter>('all');
  const [recordStatusFilter, setRecordStatusFilter] = useState<RecordStatusFilter>('all');
  const [syncFilter, setSyncFilter] = useState<SyncFilter>('all');
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [records, setRecords] = useState<LocalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const isCrm = config.module === 'crm';
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';
  const canCreate =
    kind === 'customers' || kind === 'vendors'
      ? canCreateMobileParty(
          {
            sessionRole: session?.user.role,
            bootstrapRole: bootstrap?.user.role,
            permissions: bootstrap?.permissions,
            pushableTables: bootstrap?.sync.pushable_tables,
          },
          kind,
        )
      : bootstrap?.sync.pushable_tables.includes(config.table) === true;

  const load = useCallback(async () => {
    if (!scopeKey) {
      setLoading(false);
      return;
    }
    try {
      const savedRecords = await listAllRecords(scopeKey, config.table);
      setRecords(savedRecords);
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : `Could not read ${config.title}.`);
    } finally {
      setLoading(false);
    }
  }, [config.table, config.title, scopeKey]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    let observedSync = useSyncStore.getState().lastSyncedAt;
    return useSyncStore.subscribe((state) => {
      if (!state.lastSyncedAt || state.lastSyncedAt === observedSync) return;
      observedSync = state.lastSyncedAt;
      void load();
    });
  }, [load]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await sync();
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load, sync]);

  const summary = useMemo(() => {
    const active = records.filter(recordIsActive).length;
    const needsSync = records.filter(recordNeedsSync).length;
    const outstanding = records.reduce(
      (total, record) => total + Math.max(safeNumber(record.data.outstanding_balance) ?? 0, 0),
      0,
    );
    return {
      total: records.length,
      active,
      needsSync,
      outstanding,
    };
  }, [records]);

  const filteredRecords = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return records.filter((record) => {
      if (isCrm && partyTypeFilter !== 'all' && partyType(kind, record) !== partyTypeFilter) {
        return false;
      }
      if (recordStatusFilter === 'active' && !recordIsActive(record)) return false;
      if (recordStatusFilter === 'inactive' && recordIsActive(record)) return false;
      if (!matchesSyncFilter(record, syncFilter)) return false;
      return !needle || searchText(record).includes(needle);
    });
  }, [isCrm, kind, partyTypeFilter, recordStatusFilter, records, search, syncFilter]);

  const activeFilterCount = [
    isCrm && partyTypeFilter !== 'all',
    recordStatusFilter !== 'all',
    syncFilter !== 'all',
  ].filter(Boolean).length;
  const hasFilters = Boolean(search.trim()) || activeFilterCount > 0;
  const secondarySummaryLabel = isCrm
    ? kind === 'customers'
      ? 'Receivable'
      : 'Payable'
    : 'Needs sync';
  const secondarySummaryValue = isCrm
    ? `${currency}${summary.outstanding.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
    : summary.needsSync.toLocaleString();
  const primarySummaryLabel =
    kind === 'products' ? 'Products & services' : `All ${config.title.toLocaleLowerCase()}`;

  const clearFilters = () => {
    setPartyTypeFilter('all');
    setRecordStatusFilter('all');
    setSyncFilter('all');
  };

  const kindTone =
    kind === 'customers'
      ? { color: colors.pink, soft: colors.pinkSoft }
      : kind === 'vendors' || kind === 'products'
        ? { color: colors.orange, soft: colors.orangeSoft }
        : kind === 'units'
          ? { color: colors.secondary, soft: colors.secondarySoft }
          : { color: colors.primary, soft: colors.primarySoft };

  const listHeader = (
    <View>
      <AppHeader
        back
        title={config.title}
        subtitle={
          loading && !records.length
            ? isCrm
              ? 'Loading saved relationships'
              : 'Loading saved inventory records'
            : `${summary.total.toLocaleString()} saved on this device`
        }
        action={
          canCreate ? (
            <Pressable
              accessibilityLabel={`Add ${config.singular}`}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: editPathname, params: { kind } })}
              style={({ pressed }) => [styles.add, pressed && styles.pressed]}
            >
              <Plus size={22} color={colors.white} />
            </Pressable>
          ) : undefined
        }
      />

      {syncStatus === 'offline' || syncStatus === 'error' ? (
        <View style={[styles.notice, syncStatus === 'error' && styles.errorNotice]}>
          <AlertCircle size={19} color={syncStatus === 'error' ? colors.danger : colors.warning} />
          <View style={styles.flex}>
            <Text style={styles.noticeTitle}>
              {syncStatus === 'offline' ? 'Working offline' : 'Sync needs attention'}
            </Text>
            <Text style={styles.noticeText}>
              {syncStatus === 'offline'
                ? `Showing ${config.title.toLocaleLowerCase()} saved on this device.`
                : syncError || 'Your saved records are still available. Try syncing again.'}
            </Text>
          </View>
          <Pressable
            accessibilityLabel={`Retry syncing ${config.title.toLocaleLowerCase()}`}
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => void refresh()}
            style={({ pressed }) => pressed && styles.iconPressed}
          >
            <RefreshCw size={19} color={syncStatus === 'error' ? colors.danger : colors.warning} />
          </Pressable>
        </View>
      ) : null}

      {loadError && records.length ? (
        <View style={[styles.notice, styles.errorNotice]}>
          <AlertCircle size={19} color={colors.danger} />
          <View style={styles.flex}>
            <Text style={styles.noticeTitle}>Saved records could not be refreshed</Text>
            <Text style={styles.noticeText}>{loadError} Showing the previous results.</Text>
          </View>
          <Pressable
            accessibilityLabel={`Retry reading ${config.title.toLocaleLowerCase()}`}
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => void load()}
            style={({ pressed }) => pressed && styles.iconPressed}
          >
            <RefreshCw size={19} color={colors.danger} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.summaryCard}>
        <View style={styles.primarySummary}>
          <View style={[styles.summaryIcon, { backgroundColor: kindTone.soft }]}>
            {kind === 'customers' ? (
              <UsersRound size={20} color={kindTone.color} />
            ) : kind === 'vendors' ? (
              <Store size={20} color={kindTone.color} />
            ) : kind === 'products' ? (
              <Package size={20} color={kindTone.color} />
            ) : kind === 'units' ? (
              <Ruler size={20} color={kindTone.color} />
            ) : (
              <Tags size={20} color={kindTone.color} />
            )}
          </View>
          <Text numberOfLines={1} style={styles.summaryLabel}>
            {primarySummaryLabel}
          </Text>
          <Text style={styles.summaryValue}>
            {loading && !records.length ? '—' : summary.total}
          </Text>
        </View>
        <View style={styles.summaryDetails}>
          <View style={styles.summaryDetail}>
            <View style={[styles.summaryDot, styles.activeDot]} />
            <Text style={styles.detailLabel}>Active</Text>
            <Text style={styles.detailValue}>
              {loading && !records.length ? '—' : summary.active}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryDetail}>
            <View style={[styles.summaryDot, isCrm ? styles.balanceDot : styles.syncDot]} />
            <Text style={styles.detailLabel}>{secondarySummaryLabel}</Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={styles.detailValue}
            >
              {loading && !records.length ? '—' : secondarySummaryValue}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.search}>
        <Search size={18} color={colors.inkMuted} />
        <TextInput
          accessibilityLabel={`Search ${config.title.toLocaleLowerCase()}`}
          autoCapitalize="none"
          value={search}
          onChangeText={setSearch}
          placeholder={
            isCrm
              ? 'Search name, company, phone or email'
              : kind === 'products'
                ? 'Search product, service, SKU or barcode'
                : `Search ${config.title.toLowerCase()}`
          }
          placeholderTextColor={colors.inkMuted}
          returnKeyType="search"
          style={styles.searchInput}
        />
        {search ? (
          <Pressable
            accessibilityLabel={`Clear ${config.singular} search`}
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
              : isCrm
                ? 'Party type, record and sync status'
                : 'Record and sync status'}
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
            <Text style={styles.filterLabel}>{isCrm ? 'Party type' : 'Record status'}</Text>
            {activeFilterCount ? (
              <Pressable
                accessibilityLabel={`Clear ${config.title.toLocaleLowerCase()} filters`}
                accessibilityRole="button"
                hitSlop={8}
                onPress={clearFilters}
                style={({ pressed }) => pressed && styles.iconPressed}
              >
                <Text style={styles.clearFilters}>Clear filters</Text>
              </Pressable>
            ) : null}
          </View>
          {isCrm ? (
            <>
              <View style={styles.filters}>
                {partyTypeFilters.map((type) => (
                  <Pressable
                    accessibilityLabel={`Show ${type === 'all' ? 'all party types' : `${type} parties`}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: partyTypeFilter === type }}
                    key={type}
                    onPress={() => setPartyTypeFilter(type)}
                    style={({ pressed }) => [
                      styles.filter,
                      partyTypeFilter === type && styles.filterSelected,
                      pressed && styles.filterPressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        partyTypeFilter === type && styles.filterTextSelected,
                      ]}
                    >
                      {type === 'all' ? 'All types' : type.charAt(0).toUpperCase() + type.slice(1)}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.filterLabel}>Record status</Text>
            </>
          ) : null}
          <View style={styles.filters}>
            {recordStatusFilters.map((status) => (
              <Pressable
                accessibilityLabel={`Show ${filterLabel(status).toLocaleLowerCase()} records`}
                accessibilityRole="button"
                accessibilityState={{ selected: recordStatusFilter === status }}
                key={status}
                onPress={() => setRecordStatusFilter(status)}
                style={({ pressed }) => [
                  styles.filter,
                  recordStatusFilter === status && styles.filterSelected,
                  pressed && styles.filterPressed,
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    recordStatusFilter === status && styles.filterTextSelected,
                  ]}
                >
                  {filterLabel(status)}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.filterLabel}>Sync status</Text>
          <View style={styles.filters}>
            {syncFilters.map((status) => (
              <Pressable
                accessibilityLabel={`Show ${filterLabel(status).toLocaleLowerCase()} records`}
                accessibilityRole="button"
                accessibilityState={{ selected: syncFilter === status }}
                key={status}
                onPress={() => setSyncFilter(status)}
                style={({ pressed }) => [
                  styles.filter,
                  syncFilter === status && styles.filterSelected,
                  pressed && styles.filterPressed,
                ]}
              >
                {status === 'all' ? (
                  <Text
                    style={[styles.filterText, syncFilter === status && styles.filterTextSelected]}
                  >
                    All
                  </Text>
                ) : (
                  <SyncStatusBadge status={syncFilterDots[status]} />
                )}
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.resultsHeader}>
        <Text accessibilityRole="header" style={styles.resultsTitle}>
          {filteredRecords.length} result{filteredRecords.length === 1 ? '' : 's'}
        </Text>
        {refreshing || syncStatus === 'syncing' ? (
          <ActivityIndicator
            accessibilityLabel="Syncing records"
            size="small"
            color={colors.primary}
          />
        ) : loading ? (
          <Text style={styles.sourceCopy}>Reading saved records</Text>
        ) : syncStatus === 'offline' ? (
          <Text style={styles.sourceCopy}>Available offline</Text>
        ) : lastSyncedAt ? (
          <Text style={styles.sourceCopy}>Saved on this device</Text>
        ) : (
          <Text style={styles.sourceCopy}>Local records</Text>
        )}
      </View>
    </View>
  );

  return (
    <Screen scroll={false}>
      <FlatList
        data={filteredRecords}
        keyExtractor={(item) => item.syncUuid}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={filteredRecords.length ? styles.list : styles.emptyList}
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
          const name = recordName(kind, item.data);
          const active = recordIsActive(item);
          const stock = kind === 'products' ? productStockDisplay(item.data) : null;
          const productImageUrl =
            kind === 'products' && typeof item.data.image_url === 'string'
              ? item.data.image_url.trim()
              : '';
          const categoryImageUrl =
            kind === 'product_categories' && typeof item.data.image_url === 'string'
              ? item.data.image_url.trim()
              : '';
          return (
            <Pressable
              accessibilityLabel={`Open ${config.singular} ${name}, ${active ? 'active' : 'inactive'}, ${item.syncStatus}`}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: editPathname,
                  params: { kind, syncUuid: item.syncUuid },
                })
              }
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            >
              <View style={[styles.avatar, { backgroundColor: kindTone.soft }]}>
                {productImageUrl || categoryImageUrl ? (
                  <Image
                    accessibilityLabel={`${name} image`}
                    contentFit="cover"
                    source={{ uri: productImageUrl || categoryImageUrl }}
                    style={styles.categoryImage}
                    transition={150}
                  />
                ) : isCrm ? (
                  <Text style={[styles.avatarText, { color: kindTone.color }]}>
                    {name.charAt(0).toUpperCase() || '?'}
                  </Text>
                ) : kind === 'products' ? (
                  <Package size={20} color={kindTone.color} />
                ) : kind === 'units' ? (
                  <Ruler size={20} color={kindTone.color} />
                ) : (
                  <Tags size={20} color={kindTone.color} />
                )}
              </View>
              <View style={styles.rowCopy}>
                <View style={styles.rowTitleLine}>
                  <Text numberOfLines={1} style={styles.name}>
                    {name}
                  </Text>
                  {!active ? (
                    <View style={styles.inactiveBadge}>
                      <Text style={styles.inactiveText}>INACTIVE</Text>
                    </View>
                  ) : null}
                </View>
                <Text numberOfLines={1} style={styles.meta}>
                  {rowDetails(kind, item)}
                </Text>
                {stock ? (
                  <View
                    accessibilityLabel={`Stock status: ${stock.label}`}
                    style={[styles.stockBadge, styles[`stockBadge_${stock.tone}`]]}
                  >
                    <View style={[styles.stockDot, styles[`stockDot_${stock.tone}`]]} />
                    <Text style={[styles.stockText, styles[`stockText_${stock.tone}`]]}>
                      {stock.label}
                    </Text>
                  </View>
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
          loading ? (
            <View style={styles.empty}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.emptyText}>Reading saved {config.title.toLowerCase()}...</Text>
            </View>
          ) : loadError && !records.length ? (
            <View style={styles.empty}>
              <AlertCircle size={38} color={colors.danger} />
              <Text style={styles.emptyTitle}>{config.title} could not be opened</Text>
              <Text style={styles.emptyText}>{loadError}</Text>
              <Pressable
                accessibilityLabel={`Retry reading ${config.title.toLocaleLowerCase()}`}
                accessibilityRole="button"
                onPress={() => {
                  setLoading(true);
                  void load();
                }}
                style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
              >
                <RefreshCw size={17} color={colors.white} />
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.empty}>
              <View style={[styles.emptyIcon, { backgroundColor: kindTone.soft }]}>
                {kind === 'customers' ? (
                  <UsersRound size={28} color={kindTone.color} />
                ) : kind === 'vendors' ? (
                  <Store size={28} color={kindTone.color} />
                ) : kind === 'products' ? (
                  <Package size={28} color={kindTone.color} />
                ) : kind === 'units' ? (
                  <Ruler size={28} color={kindTone.color} />
                ) : (
                  <Tags size={28} color={kindTone.color} />
                )}
              </View>
              <Text style={styles.emptyTitle}>
                {hasFilters
                  ? `No matching ${config.title.toLowerCase()}`
                  : `No ${config.title.toLowerCase()} yet`}
              </Text>
              <Text style={styles.emptyText}>
                {hasFilters
                  ? 'Try clearing the search or filters.'
                  : canCreate
                    ? `Add your first ${config.singular}; it will stay available offline and sync when connected.`
                    : 'Connect and sync to make the records allowed for your role available offline.'}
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
      ...shadow.card,
    },
    list: { paddingBottom: 42, gap: 10 },
    emptyList: { flexGrow: 1, paddingBottom: 60 },
    notice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      marginTop: 3,
      borderRadius: radius.md,
      backgroundColor: colors.warningSoft,
    },
    errorNotice: { backgroundColor: colors.dangerSoft },
    noticeTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
    noticeText: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 2 },
    summaryCard: {
      minHeight: 112,
      flexDirection: 'row',
      marginTop: 14,
      overflow: 'hidden',
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    primarySummary: {
      width: '54%',
      minWidth: 0,
      justifyContent: 'center',
      padding: 15,
      borderRightWidth: StyleSheet.hairlineWidth,
      borderRightColor: colors.border,
    },
    summaryIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
    },
    summaryLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '700', marginTop: 8 },
    summaryValue: { color: colors.ink, fontSize: 22, fontWeight: '900', marginTop: 2 },
    summaryDetails: { flex: 1, minWidth: 0, paddingVertical: 8 },
    summaryDetail: { flex: 1, minHeight: 0, justifyContent: 'center', paddingHorizontal: 13 },
    summaryDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
    summaryDot: { width: 6, height: 6, borderRadius: 3, marginBottom: 3 },
    activeDot: { backgroundColor: colors.secondary },
    balanceDot: { backgroundColor: colors.primary },
    syncDot: { backgroundColor: colors.orange },
    detailLabel: { color: colors.inkMuted, fontSize: 8, fontWeight: '700' },
    detailValue: { color: colors.ink, fontSize: 15, fontWeight: '900', marginTop: 1 },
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
    filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingBottom: 1 },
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
    sourceCopy: { color: colors.inkMuted, fontSize: 9 },
    row: {
      minHeight: 92,
      position: 'relative',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 11,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    syncCorner: { position: 'absolute', top: 8, right: 8, zIndex: 1 },
    rowPressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
    avatar: {
      width: 40,
      height: 40,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
    },
    categoryImage: { width: '100%', height: '100%' },
    avatarText: { fontSize: 15, fontWeight: '900' },
    rowCopy: { flex: 1, minWidth: 0 },
    rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    name: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '900' },
    meta: { color: colors.inkMuted, fontSize: 9, marginTop: 4, marginBottom: 5 },
    stockBadge: {
      minHeight: 23,
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: radius.pill,
    },
    stockBadge_positive: { backgroundColor: colors.secondarySoft },
    stockBadge_warning: { backgroundColor: colors.warningSoft },
    stockBadge_danger: { backgroundColor: colors.dangerSoft },
    stockBadge_muted: { backgroundColor: colors.canvas },
    stockBadge_service: { backgroundColor: colors.primarySoft },
    stockDot: { width: 6, height: 6, borderRadius: 3 },
    stockDot_positive: { backgroundColor: colors.secondary },
    stockDot_warning: { backgroundColor: colors.warning },
    stockDot_danger: { backgroundColor: colors.danger },
    stockDot_muted: { backgroundColor: colors.inkMuted },
    stockDot_service: { backgroundColor: colors.primary },
    stockText: { fontSize: 8, fontWeight: '900' },
    stockText_positive: { color: colors.secondary },
    stockText_warning: { color: colors.warningInk },
    stockText_danger: { color: colors.danger },
    stockText_muted: { color: colors.inkMuted },
    stockText_service: { color: colors.primary },
    inactiveBadge: {
      paddingHorizontal: 6,
      paddingVertical: 3,
      borderRadius: radius.pill,
      backgroundColor: colors.dangerSoft,
    },
    inactiveText: { color: colors.danger, fontSize: 6, fontWeight: '900' },
    empty: { alignItems: 'center', paddingVertical: 70, paddingHorizontal: 28 },
    emptyIcon: {
      width: 58,
      height: 58,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 19,
    },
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
    iconPressed: { opacity: 0.6 },
  });
