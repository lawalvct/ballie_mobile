import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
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
import { listAllRecords, type LocalRecord } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import {
  documentConfigs,
  isDocumentKind,
  lineTotal,
  type DocumentKind,
  type DraftLine,
} from '@/features/documents/document-config';
import { entityName } from '@/features/entities/entity-config';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type StatusFilter =
  'all' | 'draft' | 'sent' | 'accepted' | 'rejected' | 'expired' | 'converted' | 'attention';

const statusFilters: StatusFilter[] = [
  'all',
  'draft',
  'sent',
  'accepted',
  'rejected',
  'expired',
  'converted',
  'attention',
];

function total(record: LocalRecord): number {
  const rawTotal = record.data.total_amount;
  if (rawTotal !== null && rawTotal !== undefined && rawTotal !== '') {
    const direct = Number(rawTotal);
    if (Number.isFinite(direct)) return direct;
  }
  if (!Array.isArray(record.data.items)) return 0;
  return (record.data.items as Record<string, unknown>[]).reduce((sum, item) => {
    const line = item as Partial<DraftLine> & Record<string, unknown>;
    return (
      sum +
      lineTotal({
        productSyncUuid: String(line.product_sync_uuid ?? line.productSyncUuid ?? ''),
        name: String(line.name ?? line.description ?? ''),
        quantity: String(line.quantity ?? 0),
        rate: String(line.rate ?? 0),
        discount: String(line.discount ?? 0),
      })
    );
  }, 0);
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function localCalendarDate(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function recordDate(record: LocalRecord): string {
  return String(
    record.data.quotation_date ?? record.data.voucher_date ?? record.updatedAt ?? '',
  ).slice(0, 10);
}

function formatDate(value: string): string {
  if (!isCalendarDate(value)) return 'No date';
  return new Date(value + 'T00:00:00').toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function businessStatus(record: LocalRecord): string {
  const status = String(record.data.status ?? 'draft').toLocaleLowerCase();
  const expiryDate = String(record.data.expiry_date ?? '').slice(0, 10);
  const explicitlyExpired =
    record.data.is_expired === true ||
    record.data.is_expired === 1 ||
    record.data.is_expired === '1';
  if (
    !['accepted', 'rejected', 'converted'].includes(status) &&
    (explicitlyExpired || (isCalendarDate(expiryDate) && expiryDate < localCalendarDate()))
  ) {
    return 'expired';
  }
  return status;
}

function statusLabel(status: StatusFilter | string): string {
  if (status === 'all') return 'All statuses';
  if (status === 'attention') return 'Needs attention';
  return status.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toLocaleUpperCase());
}

function documentNumber(record: LocalRecord, kind: DocumentKind): string {
  const value =
    record.data.display_number ??
    record.data.quotation_number ??
    record.data.official_quotation_number ??
    record.data.voucher_number ??
    record.data.official_voucher_number ??
    record.data.client_quotation_number ??
    record.data.client_voucher_number;
  if (value !== null && value !== undefined && String(value).trim()) {
    const text = String(value);
    if (kind === 'quotations' && /^\d+$/.test(text)) return 'QT-' + text.padStart(4, '0');
    return text;
  }
  return 'MOBILE-' + record.syncUuid.slice(0, 8).toUpperCase();
}

function freshnessLabel(value: string | null): string {
  if (!value) return 'Saved on this device';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Saved on this device';
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? 'Updated ' + date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : 'Updated ' + date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function DocumentListScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ kind: string }>();
  const kind: DocumentKind = isDocumentKind(params.kind ?? '')
    ? (params.kind as DocumentKind)
    : 'invoices';
  const config = documentConfigs[kind];
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const syncStatus = useSyncStore((state) => state.status);
  const syncError = useSyncStore((state) => state.error);
  const lastSyncedAt = useSyncStore((state) => state.lastSyncedAt);
  const [records, setRecords] = useState<LocalRecord[]>([]);
  const [customers, setCustomers] = useState<LocalRecord[]>([]);
  const [vendors, setVendors] = useState<LocalRecord[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const canCreate = bootstrap?.sync.pushable_tables.includes(config.table) === true;
  const currency =
    bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '\u20A6';

  const load = useCallback(async () => {
    if (!scopeKey) {
      setInitialLoading(false);
      return;
    }
    try {
      const [documentRows, customerRows, vendorRows] = await Promise.all([
        listAllRecords(scopeKey, config.table),
        listAllRecords(scopeKey, 'customers'),
        listAllRecords(scopeKey, 'vendors'),
      ]);
      setRecords(documentRows);
      setCustomers(customerRows);
      setVendors(vendorRows);
      setLocalError(null);
    } catch (error) {
      setLocalError(
        error instanceof Error ? error.message : 'Could not read saved ' + config.title + '.',
      );
    } finally {
      setInitialLoading(false);
    }
  }, [config.table, config.title, scopeKey]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  useEffect(
    () =>
      useSyncStore.subscribe((state, previous) => {
        if (previous.status === 'syncing' && state.status !== 'syncing') void load();
      }),
    [load],
  );

  const partyByReference = useMemo(() => {
    const buildMap = (recordsToAdd: LocalRecord[]) => {
      const map = new Map<string, LocalRecord>();
      recordsToAdd.forEach((party) => {
        map.set(party.syncUuid, party);
        if (party.serverId) map.set(party.serverId, party);
        if (party.data.id !== null && party.data.id !== undefined) {
          map.set(String(party.data.id), party);
        }
      });
      return map;
    };
    return {
      customers: buildMap(customers),
      vendors: buildMap(vendors),
    };
  }, [customers, vendors]);

  const partyName = useCallback(
    (record: LocalRecord): string => {
      const direct = record.data.customer_name ?? record.data.vendor_name ?? record.data.party_name;
      if (direct && String(direct).trim()) return String(direct);
      const customerReference = record.data.customer_sync_uuid ?? record.data.customer_id;
      if (customerReference !== null && customerReference !== undefined) {
        const customer = partyByReference.customers.get(String(customerReference));
        if (customer) return entityName('customers', customer.data);
      }
      const vendorReference = record.data.vendor_sync_uuid ?? record.data.vendor_id;
      if (vendorReference !== null && vendorReference !== undefined) {
        const vendor = partyByReference.vendors.get(String(vendorReference));
        if (vendor) return entityName('vendors', vendor.data);
      }
      return 'Party not available';
    },
    [partyByReference],
  );

  const filteredRecords = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return records.filter((record) => {
      const status = businessStatus(record);
      if (statusFilter === 'attention') {
        if (record.syncStatus !== 'failed' && record.syncStatus !== 'conflict') return false;
      } else if (statusFilter !== 'all' && status !== statusFilter) {
        return false;
      }
      const date = recordDate(record);
      if (isCalendarDate(dateFrom) && date < dateFrom) return false;
      if (isCalendarDate(dateTo) && date > dateTo) return false;
      if (!needle) return true;
      const itemText = Array.isArray(record.data.items)
        ? (record.data.items as Record<string, unknown>[])
            .map((item) => String(item.name ?? '') + ' ' + String(item.description ?? ''))
            .join(' ')
        : '';
      const haystack = [
        documentNumber(record, kind),
        record.data.reference_number,
        record.data.subject,
        record.data.document_title,
        record.data.notes,
        partyName(record),
        itemText,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase();
      return haystack.includes(needle);
    });
  }, [dateFrom, dateTo, kind, partyName, records, search, statusFilter]);

  const totalValue = records.reduce((sum, record) => sum + total(record), 0);
  const awaitingCount = records.filter((record) => businessStatus(record) === 'sent').length;
  const summaryReady = (!initialLoading && !localError) || records.length > 0;
  const activeFilterCount = [statusFilter !== 'all', Boolean(dateFrom), Boolean(dateTo)].filter(
    Boolean,
  ).length;
  const dateError =
    (dateFrom && !isCalendarDate(dateFrom)) || (dateTo && !isCalendarDate(dateTo))
      ? 'Use YYYY-MM-DD for both dates.'
      : dateFrom && dateTo && dateFrom > dateTo
        ? 'The From date must be before the To date.'
        : null;
  const hasQuery = Boolean(search.trim()) || activeFilterCount > 0;
  const money = (value: number) =>
    currency + Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const clearFilters = () => {
    setStatusFilter('all');
    setDateFrom('');
    setDateTo('');
  };
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await sync();
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load, sync]);

  const listHeader = (
    <View>
      <AppHeader
        back
        title={config.title}
        subtitle={
          initialLoading && !records.length
            ? 'Reading saved ' + config.title.toLowerCase() + '...'
            : localError && !records.length
              ? 'Saved copy unavailable'
              : records.length +
                ' ' +
                (records.length === 1 ? config.singular : config.title.toLowerCase()) +
                ' · available offline'
        }
        action={
          canCreate ? (
            <Pressable
              accessibilityLabel={'Create ' + config.singular}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/documents/[kind]/edit', params: { kind } })}
              style={({ pressed }) => [styles.add, pressed && styles.pressed]}
            >
              <Plus size={22} color={colors.white} />
            </Pressable>
          ) : undefined
        }
      />

      {syncStatus === 'offline' || syncStatus === 'error' ? (
        <View style={[styles.syncNotice, syncStatus === 'error' && styles.syncError]}>
          <AlertCircle size={18} color={syncStatus === 'error' ? colors.danger : colors.warning} />
          <View style={styles.flex}>
            <Text style={styles.syncTitle}>
              {syncStatus === 'offline' ? 'Working offline' : 'Sync needs attention'}
            </Text>
            <Text style={styles.syncText}>
              {syncError ??
                'Saved ' +
                  config.title.toLowerCase() +
                  ' remain available. New work will sync when your connection returns.'}
            </Text>
          </View>
          <Pressable
            accessibilityLabel={'Retry ' + config.singular + ' sync'}
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => void refresh()}
          >
            <RefreshCw size={19} color={colors.primary} />
          </Pressable>
        </View>
      ) : null}

      {localError && records.length ? (
        <View style={[styles.syncNotice, styles.localErrorNotice]}>
          <AlertCircle size={18} color={colors.danger} />
          <View style={styles.flex}>
            <Text style={styles.syncTitle}>Saved copy may be out of date</Text>
            <Text numberOfLines={2} style={styles.syncText}>
              {localError}
            </Text>
          </View>
          <Pressable
            accessibilityLabel={'Reload saved ' + config.title.toLowerCase()}
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => void load()}
          >
            <RefreshCw size={19} color={colors.primary} />
          </Pressable>
        </View>
      ) : null}

      <View
        accessibilityLabel={money(totalValue) + ' total ' + config.singular + ' value'}
        style={styles.stats}
      >
        <View style={styles.valueStat}>
          <View style={styles.valueStatIcon}>
            <FileText size={19} color={colors.pink} />
          </View>
          <Text style={styles.statLabel}>Total value</Text>
          <Text
            adjustsFontSizeToFit
            minimumFontScale={0.72}
            numberOfLines={1}
            style={styles.statMoney}
          >
            {summaryReady ? money(totalValue) : '—'}
          </Text>
        </View>
        <View style={styles.countStats}>
          <View style={styles.countStat}>
            <View style={[styles.countDot, styles.totalDot]} />
            <Text style={styles.countLabel}>All {config.title.toLowerCase()}</Text>
            <Text style={styles.countValue}>{summaryReady ? records.length : '—'}</Text>
          </View>
          <View style={styles.countDivider} />
          <View style={styles.countStat}>
            <View style={[styles.countDot, styles.awaitingDot]} />
            <Text style={styles.countLabel}>Awaiting reply</Text>
            <Text style={[styles.countValue, awaitingCount > 0 && styles.awaitingValue]}>
              {summaryReady ? awaitingCount : '—'}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.search}>
        <Search size={18} color={colors.inkMuted} />
        <TextInput
          accessibilityLabel={'Search ' + config.title.toLowerCase()}
          autoCapitalize="none"
          value={search}
          onChangeText={setSearch}
          placeholder="Search number, customer, subject or reference"
          placeholderTextColor={colors.inkMuted}
          returnKeyType="search"
          style={styles.searchInput}
        />
        {search ? (
          <Pressable
            accessibilityLabel="Clear search"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setSearch('')}
          >
            <Text style={styles.clear}>Clear</Text>
          </Pressable>
        ) : null}
      </View>

      <Pressable
        accessibilityLabel={
          'Filters' + (activeFilterCount ? ', ' + activeFilterCount + ' active' : '')
        }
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
              ? activeFilterCount + ' active filter' + (activeFilterCount === 1 ? '' : 's')
              : 'Status and quotation date'}
          </Text>
        </View>
        {activeFilterCount ? (
          <View style={styles.activeFilterBadge}>
            <Text style={styles.activeFilterBadgeText}>{activeFilterCount}</Text>
          </View>
        ) : null}
        {filtersExpanded ? (
          <ChevronUp size={18} color={colors.inkMuted} />
        ) : (
          <ChevronDown size={18} color={colors.inkMuted} />
        )}
      </Pressable>

      {filtersExpanded ? (
        <View style={styles.advancedFilters}>
          <Text style={styles.filterLabel}>Status</Text>
          <ScrollView
            horizontal
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filters}
          >
            {statusFilters.map((status) => (
              <Pressable
                accessibilityLabel={'Show ' + statusLabel(status).toLocaleLowerCase()}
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
                  {statusLabel(status)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.dateHeader}>
            <Text style={styles.filterLabel}>Quotation date</Text>
            {activeFilterCount ? (
              <Pressable
                accessibilityLabel="Clear quotation filters"
                accessibilityRole="button"
                hitSlop={8}
                onPress={clearFilters}
              >
                <Text style={styles.clearFilters}>Clear filters</Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.dateFilters}>
            <View style={styles.dateField}>
              <Text style={styles.dateLabel}>From</Text>
              <TextInput
                accessibilityLabel="Quotation date from"
                autoCapitalize="none"
                keyboardType="numbers-and-punctuation"
                value={dateFrom}
                onChangeText={setDateFrom}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.inkMuted}
                style={[styles.dateInput, dateError && styles.dateInputError]}
              />
            </View>
            <View style={styles.dateField}>
              <Text style={styles.dateLabel}>To</Text>
              <TextInput
                accessibilityLabel="Quotation date to"
                autoCapitalize="none"
                keyboardType="numbers-and-punctuation"
                value={dateTo}
                onChangeText={setDateTo}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.inkMuted}
                style={[styles.dateInput, dateError && styles.dateInputError]}
              />
            </View>
          </View>
          {dateError ? <Text style={styles.dateError}>{dateError}</Text> : null}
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
        ) : initialLoading ? (
          <Text style={styles.deviceCopy}>Reading saved {config.title.toLowerCase()}</Text>
        ) : localError ? (
          <Text style={styles.staleCopy}>Saved copy may be stale</Text>
        ) : syncStatus === 'offline' ? (
          <Text style={styles.deviceCopy}>Available offline</Text>
        ) : (
          <Text style={styles.deviceCopy}>{freshnessLabel(lastSyncedAt)}</Text>
        )}
      </View>
    </View>
  );

  return (
    <Screen scroll={false}>
      <FlatList
        data={filteredRecords}
        keyExtractor={(item) => item.syncUuid}
        keyboardShouldPersistTaps="handled"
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
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => {
          const number = documentNumber(item, kind);
          const date = recordDate(item);
          const status = businessStatus(item);
          const party = partyName(item);
          const statusDanger = status === 'rejected' || status === 'expired';
          const statusSuccess = status === 'accepted' || status === 'converted';
          const statusWarning = status === 'draft';
          return (
            <Pressable
              accessibilityLabel={
                'Open ' +
                config.singular +
                ' ' +
                number +
                ' for ' +
                party +
                ', ' +
                statusLabel(status) +
                ', ' +
                money(total(item)) +
                ', sync status ' +
                item.syncStatus
              }
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: '/documents/[kind]/edit',
                  params: { kind, syncUuid: item.syncUuid },
                })
              }
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={styles.icon}>
                <FileText size={21} color={colors.pink} />
              </View>
              <View style={styles.flex}>
                <View style={styles.rowTitleLine}>
                  <Text numberOfLines={1} style={styles.number}>
                    {number}
                  </Text>
                  <View
                    style={[
                      styles.businessBadge,
                      statusDanger && styles.statusDangerBadge,
                      statusSuccess && styles.statusSuccessBadge,
                      statusWarning && styles.statusWarningBadge,
                    ]}
                  >
                    <Text
                      style={[
                        styles.businessBadgeText,
                        statusDanger && styles.statusDangerText,
                        statusSuccess && styles.statusSuccessText,
                        statusWarning && styles.statusWarningText,
                      ]}
                    >
                      {statusLabel(status).toLocaleUpperCase()}
                    </Text>
                  </View>
                </View>
                <Text numberOfLines={1} style={styles.customer}>
                  {party}
                </Text>
                <Text numberOfLines={1} style={styles.meta}>
                  {formatDate(date)} · {money(total(item))}
                </Text>
              </View>
              <ChevronRight size={18} color={colors.inkMuted} />
              <View style={styles.syncCorner}>
                <SyncStatusBadge status={item.syncStatus} />
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          initialLoading ? (
            <View style={styles.empty}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.emptyTitle}>Reading saved {config.title.toLowerCase()}</Text>
              <Text style={styles.emptyText}>Checking the offline copy on this device...</Text>
            </View>
          ) : localError && !records.length ? (
            <View style={styles.empty}>
              <AlertCircle size={38} color={colors.danger} />
              <Text style={styles.emptyTitle}>
                Saved {config.title.toLowerCase()} are unavailable
              </Text>
              <Text style={styles.emptyText}>{localError}</Text>
              <Pressable
                accessibilityLabel={'Retry loading ' + config.title.toLowerCase()}
                accessibilityRole="button"
                onPress={() => void load()}
                style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
              >
                <RefreshCw size={17} color={colors.white} />
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.empty}>
              <CalendarClock size={38} color={colors.pink} />
              <Text style={styles.emptyTitle}>
                {hasQuery
                  ? 'No matching ' + config.title.toLowerCase()
                  : 'No ' + config.title.toLowerCase() + ' yet'}
              </Text>
              <Text style={styles.emptyText}>
                {hasQuery
                  ? 'Try another search or clear the advanced filters.'
                  : canCreate
                    ? 'Create a ' +
                      config.singular +
                      ' online or offline. It will receive an official number after sync.'
                    : 'Your current role has no mobile document creation access.'}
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
    syncNotice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      marginTop: 3,
      borderRadius: radius.md,
      backgroundColor: colors.warningSoft,
    },
    syncError: { backgroundColor: colors.dangerSoft },
    localErrorNotice: { marginTop: 9, backgroundColor: colors.dangerSoft },
    syncTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
    syncText: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 2 },
    stats: {
      minHeight: 116,
      flexDirection: 'row',
      marginTop: 14,
      overflow: 'hidden',
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    valueStat: {
      width: '56%',
      minWidth: 0,
      justifyContent: 'center',
      padding: 15,
      borderRightWidth: StyleSheet.hairlineWidth,
      borderRightColor: colors.border,
    },
    valueStatIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.pinkSoft,
    },
    statLabel: {
      color: colors.inkMuted,
      fontSize: 10,
      fontWeight: '700',
      marginTop: 9,
    },
    statMoney: { color: colors.ink, fontSize: 20, fontWeight: '900', marginTop: 3 },
    countStats: { flex: 1, minWidth: 0, paddingVertical: 10 },
    countStat: {
      flex: 1,
      minHeight: 0,
      justifyContent: 'center',
      paddingHorizontal: 14,
    },
    countDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
    countDot: { width: 6, height: 6, borderRadius: 3, marginBottom: 4 },
    totalDot: { backgroundColor: colors.pink },
    awaitingDot: { backgroundColor: colors.orange },
    countLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '700' },
    countValue: { color: colors.ink, fontSize: 18, fontWeight: '900', marginTop: 1 },
    awaitingValue: { color: colors.orange },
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
    dateHeader: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
    },
    clearFilters: {
      color: colors.primary,
      fontSize: 9,
      fontWeight: '900',
      marginBottom: 7,
    },
    dateFilters: { flexDirection: 'row', gap: 9 },
    dateField: { flex: 1 },
    dateLabel: {
      color: colors.inkMuted,
      fontSize: 8,
      fontWeight: '700',
      marginBottom: 4,
    },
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
    dateInputError: { borderColor: colors.danger },
    dateError: { color: colors.danger, fontSize: 9, lineHeight: 13, marginTop: 7 },
    resultsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 20,
      marginBottom: 2,
    },
    resultsTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
    deviceCopy: { color: colors.inkMuted, fontSize: 9 },
    staleCopy: { color: colors.danger, fontSize: 9, fontWeight: '700' },
    row: {
      minHeight: 94,
      position: 'relative',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 13,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    syncCorner: { position: 'absolute', top: 8, right: 8, zIndex: 1 },
    icon: {
      width: 42,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.pinkSoft,
    },
    rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    number: { flex: 1, color: colors.ink, fontSize: 14, fontWeight: '900' },
    customer: { color: colors.ink, fontSize: 11, fontWeight: '700', marginTop: 4 },
    meta: { color: colors.inkMuted, fontSize: 9, marginTop: 5 },
    businessBadge: {
      maxWidth: '45%',
      paddingHorizontal: 7,
      paddingVertical: 4,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    businessBadgeText: { color: colors.primary, fontSize: 7, fontWeight: '900' },
    statusDangerBadge: { backgroundColor: colors.dangerSoft },
    statusDangerText: { color: colors.danger },
    statusSuccessBadge: { backgroundColor: colors.secondarySoft },
    statusSuccessText: { color: colors.secondary },
    statusWarningBadge: { backgroundColor: colors.warningSoft },
    statusWarningText: { color: colors.warningInk },
    pressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
    retry: {
      minHeight: 42,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      marginTop: 16,
      paddingHorizontal: 18,
      borderRadius: 14,
      backgroundColor: colors.primary,
    },
    retryText: { color: colors.white, fontSize: 12, fontWeight: '900' },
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
  });
