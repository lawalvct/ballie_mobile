import { router, useFocusEffect } from 'expo-router';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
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
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { toCalendarDate } from '@/utils/calendar-date';

type CountStatus = 'all' | 'draft' | 'pending' | 'approved' | 'cancelled';

const statuses: CountStatus[] = ['all', 'draft', 'pending', 'approved', 'cancelled'];

function countStatus(record: LocalRecord): Exclude<CountStatus, 'all'> {
  const value = String(record.data.status ?? 'draft').toLocaleLowerCase();
  if (value === 'pending' || value === 'approved' || value === 'cancelled') return value;
  return 'draft';
}

function statusLabel(status: CountStatus): string {
  if (status === 'all') return 'All statuses';
  if (status === 'pending') return 'Pending approval';
  return status.charAt(0).toLocaleUpperCase() + status.slice(1);
}

function countNumber(record: LocalRecord): string {
  return String(
    record.data.voucher_number ??
      record.data.client_count_number ??
      `COUNT-${record.syncUuid.slice(0, 8).toLocaleUpperCase()}`,
  );
}

function itemCount(record: LocalRecord): number {
  return Array.isArray(record.data.items)
    ? record.data.items.length
    : Number(record.data.total_items ?? 0);
}

function relationKey(record: LocalRecord): string | null {
  const value = record.serverId ?? record.data.id;
  return value == null || String(value).trim() === '' ? null : String(value);
}

export function PhysicalStockScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const syncStatus = useSyncStore((state) => state.status);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const [records, setRecords] = useState<LocalRecord[]>([]);
  const [locations, setLocations] = useState<LocalRecord[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<CountStatus>('all');
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const canCreate = bootstrap?.sync.pushable_tables.includes('physical_stock_vouchers') === true;

  const load = useCallback(async () => {
    if (!scopeKey) {
      setLoading(false);
      return;
    }
    try {
      const [savedCounts, savedLocations] = await Promise.all([
        listRecords(scopeKey, 'physical_stock_vouchers', '', 5000),
        listRecords(scopeKey, 'stock_locations', '', 500),
      ]);
      setRecords(savedCounts);
      setLocations(savedLocations);
      setLoadError('');
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : 'Could not read saved physical counts.',
      );
    } finally {
      setLoading(false);
    }
  }, [scopeKey]);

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

  const locationNames = useMemo(() => {
    const byServerId = new Map<string, string>();
    const bySyncUuid = new Map<string, string>();
    locations.forEach((location) => {
      const name = String(location.data.name ?? 'Stock location');
      const id = relationKey(location);
      if (id) byServerId.set(id, name);
      bySyncUuid.set(location.syncUuid, name);
    });
    return { byServerId, bySyncUuid };
  }, [locations]);

  const locationName = useCallback(
    (record: LocalRecord) =>
      locationNames.bySyncUuid.get(String(record.data.stock_location_sync_uuid ?? '')) ??
      locationNames.byServerId.get(String(record.data.stock_location_id ?? '')) ??
      'All stock',
    [locationNames],
  );

  const summary = useMemo(
    () => ({
      total: records.length,
      review: records.filter((record) => ['draft', 'pending'].includes(countStatus(record))).length,
      approved: records.filter((record) => countStatus(record) === 'approved').length,
    }),
    [records],
  );

  const filteredRecords = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return records
      .filter((record) => statusFilter === 'all' || countStatus(record) === statusFilter)
      .filter((record) => {
        if (!needle) return true;
        return [
          countNumber(record),
          record.data.reference_number,
          record.data.remarks,
          record.data.adjustment_type,
          locationName(record),
        ]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase()
          .includes(needle);
      })
      .sort((left, right) =>
        String(right.data.voucher_date ?? right.data.created_at ?? '').localeCompare(
          String(left.data.voucher_date ?? left.data.created_at ?? ''),
        ),
      );
  }, [locationName, records, search, statusFilter]);

  const header = (
    <View>
      <AppHeader
        back
        title="Physical stock"
        subtitle="Count actual stock and send drafts for approval"
        action={
          canCreate ? (
            <Pressable
              accessibilityLabel="Create physical count"
              accessibilityRole="button"
              onPress={() => router.push('/inventory/physical-stock/edit')}
              style={({ pressed }) => [styles.add, pressed && styles.pressed]}
            >
              <Plus size={22} color={colors.white} />
            </Pressable>
          ) : undefined
        }
      />

      {loadError ? (
        <View style={styles.notice}>
          <AlertCircle size={19} color={colors.danger} />
          <View style={styles.flex}>
            <Text style={styles.noticeTitle}>Saved counts could not be refreshed</Text>
            <Text style={styles.noticeText}>{loadError}</Text>
          </View>
          <Pressable accessibilityLabel="Retry loading counts" onPress={() => void load()}>
            <RefreshCw size={18} color={colors.danger} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.summaryCard}>
        <View style={styles.summaryPrimary}>
          <View style={styles.summaryIcon}>
            <ClipboardCheck size={21} color={colors.primary} />
          </View>
          <Text style={styles.summaryPrimaryLabel}>TOTAL COUNTS</Text>
          <Text style={styles.summaryPrimaryValue}>
            {loading && !records.length ? '—' : summary.total.toLocaleString()}
          </Text>
        </View>
        <View style={styles.summaryDetail}>
          <View style={styles.summaryDetailRow}>
            <View style={[styles.summaryDot, styles.reviewDot]} />
            <Text style={styles.summaryDetailLabel}>Needs review</Text>
            <Text style={styles.summaryDetailValue}>{summary.review.toLocaleString()}</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryDetailRow}>
            <View style={[styles.summaryDot, styles.approvedDot]} />
            <Text style={styles.summaryDetailLabel}>Approved</Text>
            <Text style={styles.summaryDetailValue}>{summary.approved.toLocaleString()}</Text>
          </View>
        </View>
      </View>

      <View style={styles.searchBox}>
        <Search size={18} color={colors.inkMuted} />
        <TextInput
          autoCapitalize="none"
          onChangeText={setSearch}
          placeholder="Search number, reference or location"
          placeholderTextColor={colors.inkMuted}
          returnKeyType="search"
          style={styles.searchInput}
          value={search}
        />
        {search ? (
          <Pressable accessibilityLabel="Clear search" onPress={() => setSearch('')}>
            <Text style={styles.clearText}>Clear</Text>
          </Pressable>
        ) : null}
      </View>

      <Pressable
        accessibilityLabel={`Approval filters. ${statusLabel(statusFilter)} selected`}
        accessibilityRole="button"
        accessibilityState={{ expanded: filtersExpanded }}
        onPress={() => setFiltersExpanded((expanded) => !expanded)}
        style={({ pressed }) => [styles.filterToggle, pressed && styles.pressed]}
      >
        <View style={styles.filterIcon}>
          <SlidersHorizontal size={18} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.filterTitle}>Approval status</Text>
          <Text style={styles.filterText}>{statusLabel(statusFilter)}</Text>
        </View>
        {filtersExpanded ? (
          <ChevronUp size={18} color={colors.primary} />
        ) : (
          <ChevronDown size={18} color={colors.inkMuted} />
        )}
      </Pressable>

      {filtersExpanded ? (
        <View style={styles.filters}>
          {statuses.map((status) => (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: statusFilter === status }}
              key={status}
              onPress={() => setStatusFilter(status)}
              style={[styles.filterChip, statusFilter === status && styles.filterChipSelected]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  statusFilter === status && styles.filterChipTextSelected,
                ]}
              >
                {statusLabel(status)}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={styles.resultsHeader}>
        <Text style={styles.resultsTitle}>
          {filteredRecords.length} result{filteredRecords.length === 1 ? '' : 's'}
        </Text>
        {refreshing || syncStatus === 'syncing' ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <Text style={styles.resultsHint}>Saved on this device</Text>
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
        ListHeaderComponent={header}
        refreshControl={
          <RefreshControl
            colors={[colors.primary]}
            onRefresh={() => void refresh()}
            refreshing={refreshing}
            tintColor={colors.primary}
          />
        }
        renderItem={({ item }) => {
          const status = countStatus(item);
          const countItems = itemCount(item);
          const adjustmentType = String(item.data.adjustment_type ?? '').toLocaleLowerCase();
          return (
            <Pressable
              accessibilityLabel={`Open ${countNumber(item)}, ${statusLabel(status)}, ${countItems} products`}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: '/inventory/physical-stock/edit',
                  params: { syncUuid: item.syncUuid },
                })
              }
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            >
              <View style={styles.rowIcon}>
                <ClipboardCheck size={20} color={colors.primary} />
              </View>
              <View style={styles.rowCopy}>
                <Text numberOfLines={1} style={styles.rowTitle}>
                  {countNumber(item)}
                </Text>
                <Text numberOfLines={1} style={styles.rowMeta}>
                  {[
                    toCalendarDate(item.data.voucher_date),
                    locationName(item),
                    `${countItems.toLocaleString()} product${countItems === 1 ? '' : 's'}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <View style={styles.rowBadges}>
                  <View
                    style={[
                      styles.statusPill,
                      status === 'approved' && styles.statusApproved,
                      status === 'pending' && styles.statusPending,
                      status === 'cancelled' && styles.statusCancelled,
                    ]}
                  >
                    {status === 'approved' ? (
                      <CheckCircle2 size={11} color={colors.secondary} />
                    ) : null}
                    <Text
                      style={[
                        styles.statusText,
                        status === 'approved' && styles.statusTextApproved,
                        status === 'pending' && styles.statusTextPending,
                        status === 'cancelled' && styles.statusTextCancelled,
                      ]}
                    >
                      {statusLabel(status)}
                    </Text>
                  </View>
                  {adjustmentType ? (
                    <Text style={styles.adjustmentType}>
                      {adjustmentType === 'excess'
                        ? 'Stock surplus'
                        : adjustmentType === 'shortage'
                          ? 'Stock shortage'
                          : 'Mixed variance'}
                    </Text>
                  ) : null}
                </View>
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
              <Text style={styles.emptyText}>Reading saved physical counts…</Text>
            </View>
          ) : (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <ClipboardCheck size={29} color={colors.primary} />
              </View>
              <Text style={styles.emptyTitle}>
                {search || statusFilter !== 'all' ? 'No matching counts' : 'No physical counts yet'}
              </Text>
              <Text style={styles.emptyText}>
                {search || statusFilter !== 'all'
                  ? 'Try clearing the search or choosing another approval status.'
                  : 'Start a count, enter actual quantities offline, and sync it for web review.'}
              </Text>
            </View>
          )
        }
        showsVerticalScrollIndicator={false}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
    add: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 15,
      backgroundColor: colors.primary,
      ...shadow.card,
    },
    notice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      marginTop: 8,
      borderRadius: radius.md,
      backgroundColor: colors.dangerSoft,
    },
    noticeTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
    noticeText: { color: colors.danger, fontSize: 9, lineHeight: 14, marginTop: 2 },
    summaryCard: {
      minHeight: 112,
      flexDirection: 'row',
      marginTop: 14,
      overflow: 'hidden',
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    summaryPrimary: {
      width: '52%',
      justifyContent: 'center',
      padding: 15,
      borderRightWidth: StyleSheet.hairlineWidth,
      borderRightColor: colors.border,
    },
    summaryIcon: {
      width: 35,
      height: 35,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.primarySoft,
    },
    summaryPrimaryLabel: {
      color: colors.inkMuted,
      fontSize: 8,
      fontWeight: '900',
      letterSpacing: 0.7,
      marginTop: 8,
    },
    summaryPrimaryValue: { color: colors.ink, fontSize: 22, fontWeight: '900', marginTop: 2 },
    summaryDetail: { flex: 1, paddingVertical: 8 },
    summaryDetailRow: { flex: 1, justifyContent: 'center', paddingHorizontal: 13 },
    summaryDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
    summaryDot: { width: 6, height: 6, borderRadius: 3, marginBottom: 3 },
    reviewDot: { backgroundColor: colors.warning },
    approvedDot: { backgroundColor: colors.secondary },
    summaryDetailLabel: { color: colors.inkMuted, fontSize: 8, fontWeight: '700' },
    summaryDetailValue: { color: colors.ink, fontSize: 15, fontWeight: '900', marginTop: 1 },
    searchBox: {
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
    clearText: { color: colors.primary, fontSize: 10, fontWeight: '900' },
    filterToggle: {
      minHeight: 58,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 10,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    filterIcon: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    filterTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    filterText: { color: colors.inkMuted, fontSize: 9, marginTop: 2 },
    filters: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 7,
      marginTop: 8,
      padding: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    filterChip: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.pill,
    },
    filterChipSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
    filterChipText: { color: colors.inkMuted, fontSize: 10, fontWeight: '800' },
    filterChipTextSelected: { color: colors.white },
    resultsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 20,
      marginBottom: 2,
    },
    resultsTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
    resultsHint: { color: colors.inkMuted, fontSize: 9 },
    list: { gap: 10, paddingBottom: 42 },
    emptyList: { flexGrow: 1, paddingBottom: 60 },
    row: {
      minHeight: 100,
      position: 'relative',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    rowPressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
    rowIcon: {
      width: 42,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
    },
    rowCopy: { flex: 1, minWidth: 0 },
    rowTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
    rowMeta: { color: colors.inkMuted, fontSize: 9, marginTop: 4 },
    rowBadges: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: radius.pill,
      backgroundColor: colors.canvas,
    },
    statusApproved: { backgroundColor: colors.secondarySoft },
    statusPending: { backgroundColor: colors.warningSoft },
    statusCancelled: { backgroundColor: colors.dangerSoft },
    statusText: { color: colors.inkMuted, fontSize: 8, fontWeight: '900' },
    statusTextApproved: { color: colors.secondary },
    statusTextPending: { color: colors.warningInk },
    statusTextCancelled: { color: colors.danger },
    adjustmentType: { color: colors.inkMuted, fontSize: 8, fontWeight: '700' },
    syncCorner: { position: 'absolute', top: 8, right: 8, zIndex: 1 },
    empty: { alignItems: 'center', paddingVertical: 70, paddingHorizontal: 28 },
    emptyIcon: {
      width: 58,
      height: 58,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 19,
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 12 },
    emptyText: {
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
      marginTop: 6,
    },
  });
