import { router, useFocusEffect } from 'expo-router';
import {
  AlertCircle,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Eye,
  FilePenLine,
  FileText,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { currencyPrecision, savedDocumentCurrency } from '@/features/documents/document-currency';
import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { listOutbox, listRecords, type LocalRecord, type OutboxItem } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import {
  calculateInvoiceTotals,
  classifyInvoiceVoucherType,
  isCalendarDate,
  localCalendarDate,
  type InvoiceFamily,
  type InvoiceLineDraft,
  type InvoiceVoucherType,
} from '@/features/documents/invoice-draft';
import {
  deleteInvoiceDraft,
  listInvoiceDrafts,
  type InvoiceDraft,
} from '@/features/documents/invoice-draft-repository';
import { canCreateMobileInvoice } from '@/features/documents/invoice-permissions';
import { recordName } from '@/features/records/record-config';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { toCalendarDate } from '@/utils/calendar-date';
import { DateField } from '@/components/ui/DateField';

type FamilyFilter = 'all' | 'sales' | 'purchase' | 'returns';
type StatusFilter = 'all' | 'draft' | 'posted' | 'overdue' | 'attention';
type RowItem = { kind: 'draft'; draft: InvoiceDraft } | { kind: 'invoice'; record: LocalRecord };

function voucherTypeData(record: LocalRecord): InvoiceVoucherType {
  return record.data as InvoiceVoucherType;
}

function draftLines(data: Record<string, unknown>): InvoiceLineDraft[] {
  if (!Array.isArray(data.items)) return [];
  return (data.items as Record<string, unknown>[]).map((item) => ({
    productSyncUuid: String(item.product_sync_uuid ?? ''),
    name: String(item.name ?? item.description ?? 'Item'),
    description: String(item.description ?? item.name ?? ''),
    quantity: String(item.quantity ?? 0),
    rate: String(item.rate ?? 0),
    discount: String(item.discount ?? 0),
    vatRate: String(item.vat_rate ?? 0),
  }));
}

function invoiceTotal(record: LocalRecord): number {
  const direct = Number(record.data.total_amount);
  if (Number.isFinite(direct)) return direct;
  return calculateInvoiceTotals(draftLines(record.data)).grandTotal ?? 0;
}

function draftTotal(draft: InvoiceDraft): number {
  const lines = Array.isArray(draft.payload.lines)
    ? (draft.payload.lines as InvoiceLineDraft[])
    : [];
  const adjustments = Array.isArray(draft.payload.adjustments)
    ? (draft.payload.adjustments as never[])
    : [];
  return (
    calculateInvoiceTotals(lines, adjustments, {
      enabled: false,
      appliesTo: 'items_only',
      currencyCode: String(draft.payload.transaction_currency_code ?? 'NGN'),
    }).grandTotal ?? 0
  );
}

function familyFilterFor(family: InvoiceFamily | null): Exclude<FamilyFilter, 'all'> | null {
  if (family === 'sales_invoice') return 'sales';
  if (family === 'purchase_invoice') return 'purchase';
  if (family === 'sales_return' || family === 'purchase_return') return 'returns';
  return null;
}

export function InvoiceListScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const syncStatus = useSyncStore((state) => state.status);
  const syncError = useSyncStore((state) => state.error);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const canCreate = canCreateMobileInvoice({
    sessionRole: session?.user.role,
    bootstrapRole: bootstrap?.user.role,
    permissions: bootstrap?.permissions,
    pushableTables: bootstrap?.sync.pushable_tables,
  });
  const currency =
    bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '\u20A6';
  const [records, setRecords] = useState<LocalRecord[]>([]);
  const [drafts, setDrafts] = useState<InvoiceDraft[]>([]);
  const [voucherTypes, setVoucherTypes] = useState<LocalRecord[]>([]);
  const [customers, setCustomers] = useState<LocalRecord[]>([]);
  const [vendors, setVendors] = useState<LocalRecord[]>([]);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [search, setSearch] = useState('');
  const [familyFilter, setFamilyFilter] = useState<FamilyFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!scopeKey) return;
    const [voucherRows, typeRows, customerRows, vendorRows, localDrafts, queued] =
      await Promise.all([
        listRecords(scopeKey, 'vouchers', '', 3000),
        listRecords(scopeKey, 'voucher_types', '', 500),
        listRecords(scopeKey, 'customers', '', 5000),
        listRecords(scopeKey, 'vendors', '', 5000),
        listInvoiceDrafts(scopeKey, '', 500),
        listOutbox(scopeKey),
      ]);
    setRecords(voucherRows);
    setVoucherTypes(typeRows);
    setCustomers(customerRows);
    setVendors(vendorRows);
    setDrafts(localDrafts);
    setOutbox(queued.filter((item) => item.table === 'vouchers'));
  }, [scopeKey]);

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

  const allTypeData = useMemo(() => voucherTypes.map(voucherTypeData), [voucherTypes]);
  const typeById = useMemo(
    () => new Map(voucherTypes.map((row) => [String(row.data.id ?? row.serverId ?? ''), row])),
    [voucherTypes],
  );

  const classificationForRecord = useCallback(
    (record: LocalRecord) => {
      const type = typeById.get(String(record.data.voucher_type_id ?? ''));
      const fallback: InvoiceVoucherType = {
        id: record.data.voucher_type_id as string | number | undefined,
        code: String(record.data.voucher_type_code ?? ''),
        entry_template: String(record.data.entry_template ?? ''),
      };
      return classifyInvoiceVoucherType(type ? voucherTypeData(type) : fallback, allTypeData);
    },
    [allTypeData, typeById],
  );

  const invoiceRecords = useMemo(
    () =>
      records.filter((record) => {
        const classification = classificationForRecord(record);
        return classification.isInvoice && classification.partyKind !== null;
      }),
    [classificationForRecord, records],
  );

  const partyName = useCallback(
    (record: LocalRecord): string => {
      const classification = classificationForRecord(record);
      const uuid =
        classification.partyKind === 'vendor'
          ? String(record.data.vendor_sync_uuid ?? '')
          : String(record.data.customer_sync_uuid ?? '');
      const source = classification.partyKind === 'vendor' ? vendors : customers;
      const party = source.find((item) => item.syncUuid === uuid);
      if (party)
        return recordName(
          classification.partyKind === 'vendor' ? 'vendors' : 'customers',
          party.data,
        );
      return String(
        record.data.party_name ?? (classification.partyKind === 'vendor' ? 'Vendor' : 'Customer'),
      );
    },
    [classificationForRecord, customers, vendors],
  );

  const isOverdue = useCallback((record: LocalRecord): boolean => {
    const due = toCalendarDate(record.data.due_date);
    if (!isCalendarDate(due) || due >= localCalendarDate()) return false;
    if (record.data.status !== 'posted' || record.data.payment_status === 'paid') return false;
    return (
      Number(record.data.balance_due ??
          (record.data.currency_payment_summary as { balance_due?: string } | undefined)
            ?.balance_due ??
          record.data.total_amount ??
          0,
      ) > 0
    );
  }, []);

  const errorByUuid = useMemo(
    () => new Map(outbox.map((item) => [item.syncUuid, item.error])),
    [outbox],
  );
  const filteredInvoices = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return invoiceRecords.filter((record) => {
      const classification = classificationForRecord(record);
      if (familyFilter !== 'all' && familyFilterFor(classification.family) !== familyFilter)
        return false;
      if (statusFilter === 'draft' && record.data.status !== 'draft') return false;
      if (statusFilter === 'posted' && record.data.status !== 'posted') return false;
      if (statusFilter === 'overdue' && !isOverdue(record)) return false;
      if (
        statusFilter === 'attention' &&
        record.syncStatus !== 'failed' &&
        record.syncStatus !== 'conflict'
      )
        return false;
      const date = toCalendarDate(record.data.voucher_date);
      if (isCalendarDate(dateFrom) && date < dateFrom) return false;
      if (isCalendarDate(dateTo) && date > dateTo) return false;
      if (!needle) return true;
      const haystack = [
        record.data.voucher_number,
        record.data.official_voucher_number,
        record.data.client_voucher_number,
        record.data.reference_number,
        record.data.narration,
        record.data.voucher_type_name,
        partyName(record),
        ...draftLines(record.data).map((line) => `${line.name} ${line.description}`),
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase();
      return haystack.includes(needle);
    });
  }, [
    classificationForRecord,
    dateFrom,
    dateTo,
    familyFilter,
    invoiceRecords,
    isOverdue,
    partyName,
    search,
    statusFilter,
  ]);

  const visibleDrafts = useMemo(() => {
    if (statusFilter !== 'all' && statusFilter !== 'draft') return [];
    const needle = search.trim().toLocaleLowerCase();
    return drafts.filter((draft) => {
      if (familyFilter !== 'all') {
        const type = typeById.get(String(draft.payload.voucherTypeId ?? ''));
        const family = classifyInvoiceVoucherType(
          type ? voucherTypeData(type) : null,
          allTypeData,
        ).family;
        if (familyFilterFor(family) !== familyFilter) return false;
      }
      const date = String(draft.payload.invoiceDate ?? draft.payload.voucher_date ?? '').slice(
        0,
        10,
      );
      if (isCalendarDate(dateFrom) && date < dateFrom) return false;
      if (isCalendarDate(dateTo) && date > dateTo) return false;
      return !needle || JSON.stringify(draft.payload).toLocaleLowerCase().includes(needle);
    });
  }, [allTypeData, dateFrom, dateTo, drafts, familyFilter, search, statusFilter, typeById]);
  const rows = useMemo<RowItem[]>(
    () => [
      ...visibleDrafts.map((draft) => ({ kind: 'draft' as const, draft })),
      ...filteredInvoices.map((record) => ({ kind: 'invoice' as const, record })),
    ],
    [filteredInvoices, visibleDrafts],
  );

  const posted = invoiceRecords.filter((record) => record.data.status === 'posted');
  const overdueCount = posted.filter(isOverdue).length;
  const postedTotal = posted.reduce((sum, record) => sum + invoiceTotal(record), 0);

  const refresh = async () => {
    setRefreshing(true);
    await sync();
    await load();
    setRefreshing(false);
  };

  const removeDraft = (draft: InvoiceDraft) => {
    Alert.alert(
      'Discard local draft?',
      'This unfinished invoice has not been submitted. This action cannot be undone.',
      [
        { text: 'Keep draft', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () => {
            if (!scopeKey) return;
            void deleteInvoiceDraft(scopeKey, draft.draftUuid).then(load);
          },
        },
      ],
    );
  };

  const money = (value: number) =>
    `${currency}${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const sourceMoney = (amount: number, code: string) =>
    `${code} ${Number(amount || 0).toLocaleString(undefined, { minimumFractionDigits: currencyPrecision(code), maximumFractionDigits: currencyPrecision(code) })}`;
  const invoiceSourceLabel = (invoice: LocalRecord) =>
    invoice.data.transaction_currency_code
      ? ` · ${sourceMoney(Number(invoice.data.transaction_total_amount), savedDocumentCurrency(invoice.data, bootstrap?.tenant.currency?.code ?? 'NGN'))} original`
      : '';
  const activeFilterCount = [
    familyFilter !== 'all',
    statusFilter !== 'all',
    Boolean(dateFrom),
    Boolean(dateTo),
  ].filter(Boolean).length;
  const clearFilters = () => {
    setFamilyFilter('all');
    setStatusFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  const listHeader = (
    <View>
      <AppHeader
        back
        title="Invoices"
        subtitle={`${invoiceRecords.length} invoices · ${drafts.length} unfinished`}
        action={
          canCreate ? (
            <Pressable
              accessibilityLabel="Create invoice"
              accessibilityRole="button"
              onPress={() =>
                router.push({ pathname: '/documents/[kind]/edit', params: { kind: 'invoices' } })
              }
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
                'You can keep creating invoices. They will sync when your connection returns.'}
            </Text>
          </View>
          <Pressable
            accessibilityLabel="Retry invoice sync"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => void refresh()}
          >
            <RefreshCw size={19} color={colors.primary} />
          </Pressable>
        </View>
      ) : null}

      {canCreate ? (
        <View style={styles.shortcuts}>
          <Pressable
            accessibilityLabel="Create sales invoice"
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: '/documents/[kind]/edit',
                params: { kind: 'invoices', voucherTypeCode: 'SV' },
              })
            }
            style={({ pressed }) => [
              styles.shortcut,
              styles.salesShortcut,
              pressed && styles.pressed,
            ]}
          >
            <View style={[styles.shortcutIcon, styles.salesShortcutIcon]}>
              <TrendingUp size={20} color={colors.primary} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.shortcutTitle}>Sales invoice</Text>
              <Text style={styles.shortcutText}>Customer invoice</Text>
            </View>
            <ChevronRight size={17} color={colors.primary} />
          </Pressable>
          <Pressable
            accessibilityLabel="Create purchase bill"
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: '/documents/[kind]/edit',
                params: { kind: 'invoices', voucherTypeCode: 'PUR' },
              })
            }
            style={({ pressed }) => [
              styles.shortcut,
              styles.purchaseShortcut,
              pressed && styles.pressed,
            ]}
          >
            <View style={[styles.shortcutIcon, styles.purchaseShortcutIcon]}>
              <ShoppingCart size={20} color={colors.orange} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.shortcutTitle}>Purchase bill</Text>
              <Text style={styles.shortcutText}>Vendor invoice</Text>
            </View>
            <ChevronRight size={17} color={colors.orange} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.stats}>
        <View style={styles.postedStat}>
          <View style={styles.postedStatIcon}>
            <FileText size={19} color={colors.secondary} />
          </View>
          <Text style={styles.statLabel}>Posted total in base currency</Text>
          <Text
            adjustsFontSizeToFit
            minimumFontScale={0.72}
            numberOfLines={1}
            style={styles.statMoney}
          >
            {money(postedTotal)}
          </Text>
        </View>
        <View style={styles.countStats}>
          <View style={styles.countStat}>
            <View style={[styles.countDot, styles.invoiceDot]} />
            <Text style={styles.countLabel}>All invoices</Text>
            <Text style={styles.countValue}>{invoiceRecords.length}</Text>
          </View>
          <View style={styles.countDivider} />
          <View style={styles.countStat}>
            <View style={[styles.countDot, styles.overdueDot]} />
            <Text style={styles.countLabel}>Overdue</Text>
            <Text style={[styles.countValue, overdueCount > 0 && styles.overdueValue]}>
              {overdueCount}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.search}>
        <Search size={18} color={colors.inkMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search number, party, reference or item"
          placeholderTextColor={colors.inkMuted}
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
              : 'Family, status and voucher date'}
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
          <Text style={styles.filterLabel}>Invoice family</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filters}
          >
            {(['all', 'sales', 'purchase', 'returns'] as FamilyFilter[]).map((value) => (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected: familyFilter === value }}
                onPress={() => setFamilyFilter(value)}
                style={({ pressed }) => [
                  styles.filter,
                  familyFilter === value && styles.filterSelected,
                  pressed && styles.filterPressed,
                ]}
              >
                <Text
                  style={[styles.filterText, familyFilter === value && styles.filterTextSelected]}
                >
                  {value === 'all' ? 'All types' : value.charAt(0).toUpperCase() + value.slice(1)}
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
            {(['all', 'draft', 'posted', 'overdue', 'attention'] as StatusFilter[]).map((value) => (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected: statusFilter === value }}
                onPress={() => setStatusFilter(value)}
                style={({ pressed }) => [
                  styles.filter,
                  statusFilter === value && styles.filterSelected,
                  pressed && styles.filterPressed,
                ]}
              >
                <Text
                  style={[styles.filterText, statusFilter === value && styles.filterTextSelected]}
                >
                  {value === 'all'
                    ? 'All statuses'
                    : value === 'attention'
                      ? 'Needs attention'
                      : value.charAt(0).toUpperCase() + value.slice(1)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.dateHeader}>
            <Text style={styles.filterLabel}>Voucher date</Text>
            {activeFilterCount ? (
              <Pressable
                accessibilityLabel="Clear invoice filters"
                accessibilityRole="button"
                hitSlop={8}
                onPress={clearFilters}
              >
                <Text style={styles.clearFilters}>Clear filters</Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.dateFilters}>
            <DateField
              label="From"
              title="Choose start date"
              accessibilityLabel="Invoice date from"
              value={dateFrom}
              onChange={setDateFrom}
              maximumDate={dateTo || undefined}
            />
            <DateField
              label="To"
              title="Choose end date"
              accessibilityLabel="Invoice date to"
              value={dateTo}
              onChange={setDateTo}
              minimumDate={dateFrom || undefined}
            />
          </View>
        </View>
      ) : null}
      <View style={styles.resultsHeader}>
        <Text style={styles.resultsTitle}>
          {rows.length} result{rows.length === 1 ? '' : 's'}
        </Text>
        {refreshing || syncStatus === 'syncing' ? (
          <ActivityIndicator
            accessibilityLabel="Syncing invoices"
            size="small"
            color={colors.primary}
          />
        ) : (
          <Text style={styles.deviceCopy}>Saved on this device</Text>
        )}
      </View>
    </View>
  );

  return (
    <Screen scroll={false}>
      <FlatList
        data={rows}
        showsVerticalScrollIndicator={false}
        keyExtractor={(item) =>
          item.kind === 'draft'
            ? `draft-${item.draft.draftUuid}`
            : `invoice-${item.record.syncUuid}`
        }
        contentContainerStyle={rows.length ? styles.list : styles.emptyList}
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
          if (item.kind === 'draft') {
            const draft = item.draft;
            const party = String(
              draft.payload.partyName ?? draft.payload.party_name ?? 'Party not selected',
            );
            const date = String(
              draft.payload.invoiceDate ?? draft.payload.voucher_date ?? localCalendarDate(),
            );
            return (
              <Pressable
                accessibilityLabel={`Continue unfinished invoice for ${party}`}
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: '/documents/[kind]/edit',
                    params: { kind: 'invoices', draftUuid: draft.draftUuid },
                  })
                }
                style={({ pressed }) => [styles.row, styles.draftRow, pressed && styles.pressed]}
              >
                <View style={[styles.icon, styles.draftIcon]}>
                  <FilePenLine size={21} color={colors.warning} />
                </View>
                <View style={styles.flex}>
                  <View style={styles.rowTitleLine}>
                    <Text numberOfLines={1} style={styles.number}>
                      Unfinished draft
                    </Text>
                    <View style={styles.businessBadge}>
                      <Text style={styles.businessBadgeText}>LOCAL</Text>
                    </View>
                  </View>
                  <Text numberOfLines={1} style={styles.party}>
                    {party}
                  </Text>
                  <Text style={styles.meta}>
                    {date} ·{' '}
                    {sourceMoney(
                      draftTotal(draft),
                      String(
                        draft.payload.transaction_currency_code ??
                          bootstrap?.tenant.currency?.code ??
                          'NGN',
                      ),
                    )}
                  </Text>
                </View>
                <View style={styles.rowActions}>
                  <Pressable
                    accessibilityLabel="Preview draft invoice"
                    accessibilityRole="button"
                    hitSlop={10}
                    onPress={(event) => {
                      event.stopPropagation();
                      router.push({
                        pathname: '/documents/[kind]/preview',
                        params: { kind: 'invoices', draftUuid: draft.draftUuid },
                      });
                    }}
                    style={({ pressed }) => [styles.previewAction, pressed && styles.iconPressed]}
                  >
                    <Eye size={18} color={colors.primary} />
                  </Pressable>
                  <Pressable
                    accessibilityLabel="Discard draft"
                    accessibilityRole="button"
                    hitSlop={10}
                    onPress={(event) => {
                      event.stopPropagation();
                      removeDraft(draft);
                    }}
                  >
                    <Trash2 size={18} color={colors.danger} />
                  </Pressable>
                </View>
              </Pressable>
            );
          }
          const invoice = item.record;
          const classification = classificationForRecord(invoice);
          const type = typeById.get(String(invoice.data.voucher_type_id ?? ''));
          const typeName = String(
            invoice.data.voucher_type_name ??
              type?.data.name ??
              classification.family?.replaceAll('_', ' ') ??
              'Invoice',
          );
          const number =
            invoice.data.voucher_number ??
            invoice.data.official_voucher_number ??
            invoice.data.client_voucher_number ??
            `MOBILE-${invoice.syncUuid.slice(0, 8).toUpperCase()}`;
          const date = toCalendarDate(invoice.data.voucher_date ?? invoice.updatedAt);
          const overdue = isOverdue(invoice);
          const error = errorByUuid.get(invoice.syncUuid);
          const businessStatus =
            invoice.syncStatus !== 'synced' && invoice.data.status === 'posted'
              ? 'Post pending'
              : overdue
                ? 'Overdue'
                : String(invoice.data.payment_status ?? invoice.data.status ?? 'draft').replaceAll(
                    '_',
                    ' ',
                  );
          return (
            <Pressable
              accessibilityLabel={`Open ${typeName} ${String(number)} for ${partyName(invoice)}`}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: '/documents/[kind]/edit',
                  params: { kind: 'invoices', syncUuid: invoice.syncUuid },
                })
              }
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View
                style={[styles.icon, classification.partyKind === 'vendor' && styles.purchaseIcon]}
              >
                <FileText
                  size={21}
                  color={classification.partyKind === 'vendor' ? colors.orange : colors.primary}
                />
              </View>
              <View style={styles.flex}>
                <View style={styles.rowTitleLine}>
                  <Text numberOfLines={1} style={styles.number}>
                    {String(number)}
                  </Text>
                  <View style={[styles.businessBadge, overdue && styles.overdueBadge]}>
                    <Text style={[styles.businessBadgeText, overdue && styles.overdueText]}>
                      {businessStatus.toUpperCase()}
                    </Text>
                  </View>
                </View>
                <Text numberOfLines={1} style={styles.party}>
                  {partyName(invoice)}
                </Text>
                <Text style={styles.meta}>
                  {typeName} · {date || 'No date'} · {money(invoiceTotal(invoice))} base
                  {invoiceSourceLabel(invoice)}
                </Text>
                {error ? (
                  <Text numberOfLines={2} style={styles.rowError}>
                    {error}
                  </Text>
                ) : null}
              </View>
              <View style={styles.rowActions}>
                <Pressable
                  accessibilityLabel="Preview and print invoice"
                  accessibilityRole="button"
                  hitSlop={10}
                  onPress={(event) => {
                    event.stopPropagation();
                    router.push({
                      pathname: '/documents/[kind]/preview',
                      params: { kind: 'invoices', syncUuid: invoice.syncUuid },
                    });
                  }}
                  style={({ pressed }) => [styles.previewAction, pressed && styles.iconPressed]}
                >
                  <Eye size={18} color={colors.primary} />
                </Pressable>
                <ChevronRight size={18} color={colors.inkMuted} />
              </View>
              <View style={styles.syncCorner}>
                <SyncStatusBadge status={invoice.syncStatus} />
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <CalendarClock size={38} color={colors.primary} />
            <Text style={styles.emptyTitle}>
              {search || familyFilter !== 'all' || statusFilter !== 'all' || dateFrom || dateTo
                ? 'No matching invoices'
                : 'No invoices yet'}
            </Text>
            <Text style={styles.emptyText}>
              {canCreate
                ? 'Create a sales or purchase invoice online or offline. It will receive an official number after sync.'
                : 'Your role has no mobile invoice creation access.'}
            </Text>
          </View>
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
    syncTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
    syncText: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 2 },
    shortcuts: { flexDirection: 'row', gap: 10, marginTop: 13 },
    shortcut: {
      flex: 1,
      minWidth: 0,
      minHeight: 82,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 12,
      borderWidth: 1,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    salesShortcut: { borderColor: colors.border },
    purchaseShortcut: { borderColor: colors.border },
    shortcutIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
    },
    salesShortcutIcon: { backgroundColor: colors.primarySoft },
    purchaseShortcutIcon: { backgroundColor: colors.orangeSoft },
    shortcutTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    shortcutText: { color: colors.inkMuted, fontSize: 9, marginTop: 3 },
    stats: {
      minHeight: 116,
      flexDirection: 'row',
      marginTop: 14,
      overflow: 'hidden',
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    postedStat: {
      width: '56%',
      minWidth: 0,
      justifyContent: 'center',
      padding: 15,
      borderRightWidth: StyleSheet.hairlineWidth,
      borderRightColor: colors.border,
    },
    postedStatIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.secondarySoft,
    },
    statLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '700', marginTop: 9 },
    statMoney: { color: colors.ink, fontSize: 20, fontWeight: '900', marginTop: 3 },
    countStats: { flex: 1, minWidth: 0, paddingVertical: 10 },
    countStat: { flex: 1, minHeight: 0, justifyContent: 'center', paddingHorizontal: 14 },
    countDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
    countDot: { width: 6, height: 6, borderRadius: 3, marginBottom: 4 },
    invoiceDot: { backgroundColor: colors.primary },
    overdueDot: { backgroundColor: colors.orange },
    countLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '700' },
    countValue: { color: colors.ink, fontSize: 18, fontWeight: '900', marginTop: 1 },
    overdueValue: { color: colors.danger },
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
    resultsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 20,
      marginBottom: 2,
    },
    resultsTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
    deviceCopy: { color: colors.inkMuted, fontSize: 9 },
    dateHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
    clearFilters: { color: colors.primary, fontSize: 9, fontWeight: '900', marginBottom: 7 },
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
    row: {
      minHeight: 96,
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
    draftRow: { borderWidth: 1, borderColor: colors.warningSoft },
    icon: {
      width: 42,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
    },
    purchaseIcon: { backgroundColor: colors.orangeSoft },
    draftIcon: { backgroundColor: colors.warningSoft },
    rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    number: { flex: 1, color: colors.ink, fontSize: 14, fontWeight: '900' },
    party: { color: colors.ink, fontSize: 11, fontWeight: '700', marginTop: 4 },
    meta: { color: colors.inkMuted, fontSize: 9, marginTop: 4 },
    businessBadge: {
      paddingHorizontal: 7,
      paddingVertical: 4,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    businessBadgeText: { color: colors.primary, fontSize: 7, fontWeight: '900' },
    overdueBadge: { backgroundColor: colors.dangerSoft },
    overdueText: { color: colors.danger },
    rowError: { color: colors.danger, fontSize: 9, lineHeight: 13, marginTop: 5 },
    rowActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    previewAction: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    pressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
    iconPressed: { opacity: 0.7, transform: [{ scale: 0.94 }] },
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
