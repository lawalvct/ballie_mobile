import { router, useFocusEffect } from 'expo-router';
import {
  AlertCircle,
  CalendarClock,
  ChevronRight,
  Eye,
  FilePenLine,
  FileText,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  TrendingUp,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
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

import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import {
  listOutbox,
  listRecords,
  type LocalRecord,
  type OutboxItem,
} from '@/database/repository';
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
import { entityName } from '@/features/entities/entity-config';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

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
  const lines = Array.isArray(draft.payload.lines) ? draft.payload.lines as InvoiceLineDraft[] : [];
  const adjustments = Array.isArray(draft.payload.adjustments) ? draft.payload.adjustments as never[] : [];
  return calculateInvoiceTotals(lines, adjustments).grandTotal ?? 0;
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
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '\u20A6';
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
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!scopeKey) return;
    const [voucherRows, typeRows, customerRows, vendorRows, localDrafts, queued] = await Promise.all([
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

  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => useSyncStore.subscribe((state, previous) => {
    if (previous.status === 'syncing' && state.status !== 'syncing') void load();
  }), [load]);

  const allTypeData = useMemo(() => voucherTypes.map(voucherTypeData), [voucherTypes]);
  const typeById = useMemo(() => new Map(voucherTypes.map((row) => [String(row.data.id ?? row.serverId ?? ''), row])), [voucherTypes]);

  const classificationForRecord = useCallback((record: LocalRecord) => {
    const type = typeById.get(String(record.data.voucher_type_id ?? ''));
    const fallback: InvoiceVoucherType = {
      id: record.data.voucher_type_id as string | number | undefined,
      code: String(record.data.voucher_type_code ?? ''),
      entry_template: String(record.data.entry_template ?? ''),
    };
    return classifyInvoiceVoucherType(type ? voucherTypeData(type) : fallback, allTypeData);
  }, [allTypeData, typeById]);

  const invoiceRecords = useMemo(() => records.filter((record) => {
    const classification = classificationForRecord(record);
    return classification.isInvoice && classification.partyKind !== null;
  }), [classificationForRecord, records]);

  const partyName = useCallback((record: LocalRecord): string => {
    const classification = classificationForRecord(record);
    const uuid = classification.partyKind === 'vendor'
      ? String(record.data.vendor_sync_uuid ?? '')
      : String(record.data.customer_sync_uuid ?? '');
    const source = classification.partyKind === 'vendor' ? vendors : customers;
    const party = source.find((item) => item.syncUuid === uuid);
    if (party) return entityName(classification.partyKind === 'vendor' ? 'vendors' : 'customers', party.data);
    return String(record.data.party_name ?? (classification.partyKind === 'vendor' ? 'Vendor' : 'Customer'));
  }, [classificationForRecord, customers, vendors]);

  const isOverdue = useCallback((record: LocalRecord): boolean => {
    const due = String(record.data.due_date ?? '').slice(0, 10);
    if (!isCalendarDate(due) || due >= localCalendarDate()) return false;
    if (record.data.status !== 'posted' || record.data.payment_status === 'paid') return false;
    return Number(record.data.balance_due ?? record.data.total_amount ?? 0) > 0;
  }, []);

  const errorByUuid = useMemo(() => new Map(outbox.map((item) => [item.syncUuid, item.error])), [outbox]);
  const filteredInvoices = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return invoiceRecords.filter((record) => {
      const classification = classificationForRecord(record);
      if (familyFilter !== 'all' && familyFilterFor(classification.family) !== familyFilter) return false;
      if (statusFilter === 'draft' && record.data.status !== 'draft') return false;
      if (statusFilter === 'posted' && record.data.status !== 'posted') return false;
      if (statusFilter === 'overdue' && !isOverdue(record)) return false;
      if (statusFilter === 'attention' && record.syncStatus !== 'failed' && record.syncStatus !== 'conflict') return false;
      const date = String(record.data.voucher_date ?? '').slice(0, 10);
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
      ].filter(Boolean).join(' ').toLocaleLowerCase();
      return haystack.includes(needle);
    });
  }, [classificationForRecord, dateFrom, dateTo, familyFilter, invoiceRecords, isOverdue, partyName, search, statusFilter]);

  const visibleDrafts = useMemo(() => {
    if (statusFilter !== 'all' && statusFilter !== 'draft') return [];
    const needle = search.trim().toLocaleLowerCase();
    return drafts.filter((draft) => {
      if (familyFilter !== 'all') {
        const type = typeById.get(String(draft.payload.voucherTypeId ?? ''));
        const family = classifyInvoiceVoucherType(type ? voucherTypeData(type) : null, allTypeData).family;
        if (familyFilterFor(family) !== familyFilter) return false;
      }
      const date = String(draft.payload.invoiceDate ?? draft.payload.voucher_date ?? '').slice(0, 10);
      if (isCalendarDate(dateFrom) && date < dateFrom) return false;
      if (isCalendarDate(dateTo) && date > dateTo) return false;
      return !needle || JSON.stringify(draft.payload).toLocaleLowerCase().includes(needle);
    });
  }, [allTypeData, dateFrom, dateTo, drafts, familyFilter, search, statusFilter, typeById]);
  const rows = useMemo<RowItem[]>(() => [
    ...visibleDrafts.map((draft) => ({ kind: 'draft' as const, draft })),
    ...filteredInvoices.map((record) => ({ kind: 'invoice' as const, record })),
  ], [filteredInvoices, visibleDrafts]);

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
    Alert.alert('Discard local draft?', 'This unfinished invoice has not been submitted. This action cannot be undone.', [
      { text: 'Keep draft', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => {
        if (!scopeKey) return;
        void deleteInvoiceDraft(scopeKey, draft.draftUuid).then(load);
      } },
    ]);
  };

  const money = (value: number) => `${currency}${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

  const listHeader = <View>
    <AppHeader back title="Invoices" subtitle={`${invoiceRecords.length} invoices · ${drafts.length} unfinished`} action={canCreate ? <Pressable accessibilityLabel="Create invoice" onPress={() => router.push({ pathname: '/documents/[kind]/edit', params: { kind: 'invoices' } })} style={styles.add}><Plus size={22} color={colors.white} /></Pressable> : undefined} />
    {syncStatus === 'offline' || syncStatus === 'error' ? <View style={[styles.syncNotice, syncStatus === 'error' && styles.syncError]}><AlertCircle size={18} color={syncStatus === 'error' ? colors.danger : colors.warning} /><View style={styles.flex}><Text style={styles.syncTitle}>{syncStatus === 'offline' ? 'Working offline' : 'Sync needs attention'}</Text><Text style={styles.syncText}>{syncError ?? 'You can keep creating invoices. They will sync when your connection returns.'}</Text></View><Pressable onPress={() => void refresh()}><RefreshCw size={19} color={colors.primary} /></Pressable></View> : null}

    {canCreate ? <View style={styles.shortcuts}><Pressable onPress={() => router.push({ pathname: '/documents/[kind]/edit', params: { kind: 'invoices', voucherTypeCode: 'SV' } })} style={[styles.shortcut, styles.salesShortcut]}><View style={styles.shortcutIcon}><TrendingUp size={20} color={colors.primary} /></View><View style={styles.flex}><Text style={styles.shortcutTitle}>Sales invoice</Text><Text style={styles.shortcutText}>Customer invoice</Text></View><ChevronRight size={17} color={colors.primary} /></Pressable><Pressable onPress={() => router.push({ pathname: '/documents/[kind]/edit', params: { kind: 'invoices', voucherTypeCode: 'PUR' } })} style={[styles.shortcut, styles.purchaseShortcut]}><View style={styles.shortcutIcon}><ShoppingCart size={20} color={colors.orange} /></View><View style={styles.flex}><Text style={styles.shortcutTitle}>Purchase bill</Text><Text style={styles.shortcutText}>Vendor invoice</Text></View><ChevronRight size={17} color={colors.orange} /></Pressable></View> : null}

    <View style={styles.stats}><View style={[styles.stat, styles.statPurple]}><Text style={styles.statLabel}>All invoices</Text><Text style={styles.statValue}>{invoiceRecords.length}</Text></View><View style={[styles.stat, styles.statGreen]}><Text style={styles.statLabel}>Posted total</Text><Text numberOfLines={1} style={styles.statMoney}>{money(postedTotal)}</Text></View><View style={[styles.stat, styles.statOrange]}><Text style={styles.statLabel}>Overdue</Text><Text style={styles.statValue}>{overdueCount}</Text></View></View>

    <View style={styles.search}><Search size={18} color={colors.inkMuted} /><TextInput value={search} onChangeText={setSearch} placeholder="Search number, party, reference or item" placeholderTextColor={colors.inkMuted} style={styles.searchInput} />{search ? <Pressable accessibilityLabel="Clear search" onPress={() => setSearch('')}><Text style={styles.clear}>Clear</Text></Pressable> : null}</View>

    <Text style={styles.filterLabel}>Invoice family</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>{(['all', 'sales', 'purchase', 'returns'] as FamilyFilter[]).map((value) => <Pressable key={value} onPress={() => setFamilyFilter(value)} style={[styles.filter, familyFilter === value && styles.filterSelected]}><Text style={[styles.filterText, familyFilter === value && styles.filterTextSelected]}>{value === 'all' ? 'All types' : value.charAt(0).toUpperCase() + value.slice(1)}</Text></Pressable>)}</ScrollView>
    <Text style={styles.filterLabel}>Status</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>{(['all', 'draft', 'posted', 'overdue', 'attention'] as StatusFilter[]).map((value) => <Pressable key={value} onPress={() => setStatusFilter(value)} style={[styles.filter, statusFilter === value && styles.filterSelected]}><Text style={[styles.filterText, statusFilter === value && styles.filterTextSelected]}>{value === 'all' ? 'All statuses' : value === 'attention' ? 'Needs attention' : value.charAt(0).toUpperCase() + value.slice(1)}</Text></Pressable>)}</ScrollView>
    <View style={styles.dateHeader}><Text style={styles.filterLabel}>Voucher date</Text>{search || familyFilter !== 'all' || statusFilter !== 'all' || dateFrom || dateTo ? <Pressable onPress={() => { setSearch(''); setFamilyFilter('all'); setStatusFilter('all'); setDateFrom(''); setDateTo(''); }}><Text style={styles.clearFilters}>Clear filters</Text></Pressable> : null}</View>
    <View style={styles.dateFilters}><View style={styles.dateField}><Text style={styles.dateLabel}>From</Text><TextInput value={dateFrom} onChangeText={setDateFrom} placeholder="YYYY-MM-DD" placeholderTextColor={colors.inkMuted} style={styles.dateInput} /></View><View style={styles.dateField}><Text style={styles.dateLabel}>To</Text><TextInput value={dateTo} onChangeText={setDateTo} placeholder="YYYY-MM-DD" placeholderTextColor={colors.inkMuted} style={styles.dateInput} /></View></View>
    <View style={styles.resultsHeader}><Text style={styles.resultsTitle}>{rows.length} result{rows.length === 1 ? '' : 's'}</Text>{refreshing || syncStatus === 'syncing' ? <Text style={styles.syncing}>Syncing...</Text> : <Text style={styles.deviceCopy}>Saved on this device</Text>}</View>
  </View>;

  return (
    <Screen scroll={false}>
      <FlatList
        data={rows}
        keyExtractor={(item) => item.kind === 'draft' ? `draft-${item.draft.draftUuid}` : `invoice-${item.record.syncUuid}`}
        contentContainerStyle={rows.length ? styles.list : styles.emptyList}
        ListHeaderComponent={listHeader}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.primary} colors={[colors.primary]} />}
        renderItem={({ item }) => {
          if (item.kind === 'draft') {
            const draft = item.draft;
            const party = String(draft.payload.partyName ?? draft.payload.party_name ?? 'Party not selected');
            const date = String(draft.payload.invoiceDate ?? draft.payload.voucher_date ?? localCalendarDate());
            return <Pressable onPress={() => router.push({ pathname: '/documents/[kind]/edit', params: { kind: 'invoices', draftUuid: draft.draftUuid } })} style={[styles.row, styles.draftRow]}><View style={[styles.icon, styles.draftIcon]}><FilePenLine size={21} color={colors.warning} /></View><View style={styles.flex}><View style={styles.rowTitleLine}><Text numberOfLines={1} style={styles.number}>Unfinished draft</Text><View style={styles.businessBadge}><Text style={styles.businessBadgeText}>LOCAL</Text></View></View><Text numberOfLines={1} style={styles.party}>{party}</Text><Text style={styles.meta}>{date} · {money(draftTotal(draft))}</Text></View><View style={styles.rowActions}><Pressable accessibilityLabel="Preview draft invoice" hitSlop={10} onPress={(event) => { event.stopPropagation(); router.push({ pathname: '/documents/[kind]/preview', params: { kind: 'invoices', draftUuid: draft.draftUuid } }); }} style={styles.previewAction}><Eye size={18} color={colors.primary} /></Pressable><Pressable accessibilityLabel="Discard draft" hitSlop={10} onPress={(event) => { event.stopPropagation(); removeDraft(draft); }}><Trash2 size={18} color={colors.danger} /></Pressable></View></Pressable>;
          }
          const invoice = item.record;
          const classification = classificationForRecord(invoice);
          const type = typeById.get(String(invoice.data.voucher_type_id ?? ''));
          const typeName = String(invoice.data.voucher_type_name ?? type?.data.name ?? classification.family?.replaceAll('_', ' ') ?? 'Invoice');
          const number = invoice.data.voucher_number ?? invoice.data.official_voucher_number ?? invoice.data.client_voucher_number ?? `MOBILE-${invoice.syncUuid.slice(0, 8).toUpperCase()}`;
          const date = String(invoice.data.voucher_date ?? invoice.updatedAt ?? '').slice(0, 10);
          const overdue = isOverdue(invoice);
          const error = errorByUuid.get(invoice.syncUuid);
          const businessStatus = invoice.syncStatus !== 'synced' && invoice.data.status === 'posted'
            ? 'Post pending'
            : overdue
              ? 'Overdue'
              : String(invoice.data.payment_status ?? invoice.data.status ?? 'draft').replaceAll('_', ' ');
          return <Pressable onPress={() => router.push({ pathname: '/documents/[kind]/edit', params: { kind: 'invoices', syncUuid: invoice.syncUuid } })} style={styles.row}><View style={[styles.icon, classification.partyKind === 'vendor' && styles.purchaseIcon]}><FileText size={21} color={classification.partyKind === 'vendor' ? colors.orange : colors.primary} /></View><View style={styles.flex}><View style={styles.rowTitleLine}><Text numberOfLines={1} style={styles.number}>{String(number)}</Text><View style={[styles.businessBadge, overdue && styles.overdueBadge]}><Text style={[styles.businessBadgeText, overdue && styles.overdueText]}>{businessStatus.toUpperCase()}</Text></View></View><Text numberOfLines={1} style={styles.party}>{partyName(invoice)}</Text><Text style={styles.meta}>{typeName} · {date || 'No date'} · {money(invoiceTotal(invoice))}</Text>{error ? <Text numberOfLines={2} style={styles.rowError}>{error}</Text> : null}<SyncStatusBadge status={invoice.syncStatus} /></View><View style={styles.rowActions}><Pressable accessibilityLabel="Preview and print invoice" hitSlop={10} onPress={(event) => { event.stopPropagation(); router.push({ pathname: '/documents/[kind]/preview', params: { kind: 'invoices', syncUuid: invoice.syncUuid } }); }} style={styles.previewAction}><Eye size={18} color={colors.primary} /></Pressable><ChevronRight size={18} color={colors.inkMuted} /></View></Pressable>;
        }}
        ListEmptyComponent={<View style={styles.empty}><CalendarClock size={38} color={colors.primary} /><Text style={styles.emptyTitle}>{search || familyFilter !== 'all' || statusFilter !== 'all' || dateFrom || dateTo ? 'No matching invoices' : 'No invoices yet'}</Text><Text style={styles.emptyText}>{canCreate ? 'Create a sales or purchase invoice online or offline. It will receive an official number after sync.' : 'Your role has no mobile invoice creation access.'}</Text></View>}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  flex: { flex: 1 }, add: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: colors.primary }, list: { paddingBottom: 42, gap: 10 }, emptyList: { flexGrow: 1, paddingBottom: 60 }, syncNotice: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginTop: 3, borderRadius: radius.md, backgroundColor: colors.warningSoft }, syncError: { backgroundColor: colors.dangerSoft }, syncTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' }, syncText: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 2 },
  shortcuts: { flexDirection: 'row', gap: 10, marginTop: 13 }, shortcut: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 11, borderWidth: 1, borderRadius: radius.md }, salesShortcut: { borderColor: colors.primary, backgroundColor: colors.primarySoft }, purchaseShortcut: { borderColor: colors.orange, backgroundColor: colors.orangeSoft }, shortcutIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.surface }, shortcutTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' }, shortcutText: { color: colors.inkMuted, fontSize: 8, marginTop: 2 },
  stats: { flexDirection: 'row', gap: 8, marginTop: 13 }, stat: { flex: 1, minWidth: 0, padding: 12, minHeight: 76, borderRadius: radius.md }, statPurple: { backgroundColor: colors.primarySoft }, statGreen: { backgroundColor: colors.secondarySoft }, statOrange: { backgroundColor: colors.orangeSoft }, statLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '700' }, statValue: { color: colors.ink, fontSize: 22, fontWeight: '900', marginTop: 8 }, statMoney: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: 12 },
  search: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 14, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface }, searchInput: { flex: 1, color: colors.ink, fontSize: 13 }, clear: { color: colors.primary, fontSize: 10, fontWeight: '900' }, filterLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 13, marginBottom: 7 }, filters: { gap: 7, paddingBottom: 1 }, filter: { paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, backgroundColor: colors.surface }, filterSelected: { borderColor: colors.primary, backgroundColor: colors.primary }, filterText: { color: colors.inkMuted, fontSize: 10, fontWeight: '700' }, filterTextSelected: { color: colors.white }, resultsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 20, marginBottom: 2 }, resultsTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' }, deviceCopy: { color: colors.inkMuted, fontSize: 9 }, syncing: { color: colors.primary, fontSize: 9, fontWeight: '800' },
  dateHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }, clearFilters: { color: colors.primary, fontSize: 9, fontWeight: '900', marginBottom: 7 }, dateFilters: { flexDirection: 'row', gap: 9 }, dateField: { flex: 1 }, dateLabel: { color: colors.inkMuted, fontSize: 8, fontWeight: '700', marginBottom: 4 }, dateInput: { minHeight: 42, paddingHorizontal: 11, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.ink, fontSize: 11 },
  row: { minHeight: 110, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card }, draftRow: { borderWidth: 1, borderColor: colors.warning }, icon: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: colors.primarySoft }, purchaseIcon: { backgroundColor: colors.orangeSoft }, draftIcon: { backgroundColor: colors.warningSoft }, rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 8 }, number: { flex: 1, color: colors.ink, fontSize: 14, fontWeight: '900' }, party: { color: colors.ink, fontSize: 11, fontWeight: '700', marginTop: 4 }, meta: { color: colors.inkMuted, fontSize: 9, marginTop: 4 }, businessBadge: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.primarySoft }, businessBadgeText: { color: colors.primary, fontSize: 7, fontWeight: '900' }, overdueBadge: { backgroundColor: colors.dangerSoft }, overdueText: { color: colors.danger }, rowError: { color: colors.danger, fontSize: 9, lineHeight: 13, marginTop: 5 }, rowActions: { alignItems: 'center', gap: 14 }, previewAction: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.primarySoft },
  empty: { alignItems: 'center', paddingVertical: 70, paddingHorizontal: 28 }, emptyTitle: { color: colors.ink, fontSize: 18, fontWeight: '900', textAlign: 'center', marginTop: 12 }, emptyText: { color: colors.inkMuted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6 },
});
