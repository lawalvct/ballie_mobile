import { useLocalSearchParams } from 'expo-router';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Filter,
  RefreshCw,
  Search,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { getApiErrorMessage } from '@/api/client';
import {
  fetchReport,
  fetchReportsManifest,
  type ReportManifestEntry,
  type ReportSnapshot,
  type ReportsManifest,
} from '@/api/reports';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { DateField } from '@/components/ui/DateField';
import { Screen } from '@/components/ui/Screen';
import { loadMeta, saveMeta } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import {
  cleanupOfflineInvoicePdfCacheUri,
  saveOfflineInvoicePdf,
  shareOfflineInvoicePdf,
} from '@/features/documents/offline-invoice-pdf';
import { InventoryReportView } from '@/features/inventory/InventoryReportView';
import {
  INVENTORY_REPORT_KEYS,
  defaultInventoryReportFilters,
  inventoryReportDateMode,
  inventoryReportQuery,
  inventoryReportSnapshotKey,
  isInventoryReportKey,
  normalizeInventoryReportData,
  type InventoryReportFilters,
  type InventoryReportOption,
  validateInventoryReportFilters,
} from '@/features/inventory/inventory-report-model';
import { downloadReportPdf } from '@/features/reports/financial-report-pdf';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

function sameQuery(left: Record<string, unknown>, right: Record<string, unknown>): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function filterSummary(key: string, filters: InventoryReportFilters): string {
  if (inventoryReportDateMode(key) === 'range') {
    return `${filters.fromDate} to ${filters.toDate}`;
  }
  return `As at ${filters.asOfDate}`;
}

function OptionField({
  label,
  value,
  options,
  emptyLabel,
  onChange,
}: {
  label: string;
  value: string;
  options: InventoryReportOption[];
  emptyLabel: string;
  onChange: (value: string) => void;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const [optionSearch, setOptionSearch] = useState('');
  const selected = options.find((option) => option.id === value);
  const needle = optionSearch.trim().toLocaleLowerCase();
  const visibleOptions = needle
    ? options.filter((option) => option.name.toLocaleLowerCase().includes(needle))
    : options;
  const openPicker = () => {
    setOptionSearch('');
    setOpen(true);
  };
  return (
    <View style={styles.optionGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected?.name ?? emptyLabel}`}
        onPress={openPicker}
        style={styles.optionField}
      >
        <Text numberOfLines={1} style={styles.optionValue}>
          {selected?.name ?? emptyLabel}
        </Text>
        <ChevronDown size={15} color={colors.inkMuted} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={styles.modalBackdrop}>
          <Pressable onPress={() => {}} style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Choose {label.toLowerCase()}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setOpen(false)}
                style={styles.modalClose}
              >
                <X size={17} color={colors.ink} />
              </Pressable>
            </View>
            {options.length > 8 ? (
              <View style={styles.modalSearch}>
                <Search size={15} color={colors.inkMuted} />
                <TextInput
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={optionSearch}
                  onChangeText={setOptionSearch}
                  placeholder={`Search ${label.toLowerCase()}`}
                  placeholderTextColor={colors.inkMuted}
                  style={styles.modalSearchInput}
                />
              </View>
            ) : null}
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: !value }}
                onPress={() => {
                  onChange('');
                  setOpen(false);
                }}
                style={[styles.optionRow, !value && styles.optionRowSelected]}
              >
                <Text style={[styles.optionRowText, !value && styles.optionRowTextSelected]}>
                  {emptyLabel}
                </Text>
              </Pressable>
              {visibleOptions.map((option) => (
                <Pressable
                  key={option.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: value === option.id }}
                  onPress={() => {
                    onChange(option.id);
                    setOpen(false);
                  }}
                  style={[styles.optionRow, value === option.id && styles.optionRowSelected]}
                >
                  <Text
                    style={[
                      styles.optionRowText,
                      value === option.id && styles.optionRowTextSelected,
                    ]}
                  >
                    {option.name}
                  </Text>
                </Pressable>
              ))}
              {visibleOptions.length === 0 ? (
                <Text style={styles.noOptions}>No matching {label.toLowerCase()} found.</Text>
              ) : null}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function ChoiceChips<T extends string>({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: T;
  choices: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const { styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.choiceGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.chips}>
        {choices.map((choice) => (
          <Pressable
            key={choice.value}
            accessibilityRole="button"
            accessibilityState={{ selected: choice.value === value }}
            onPress={() => onChange(choice.value)}
            style={[styles.chip, choice.value === value && styles.chipSelected]}
          >
            <Text style={[styles.chipText, choice.value === value && styles.chipTextSelected]}>
              {choice.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function InventoryReportDetailScreen() {
  const params = useLocalSearchParams<{
    key: string | string[];
    productId?: string | string[];
  }>();
  const key = Array.isArray(params.key) ? (params.key[0] ?? '') : (params.key ?? '');
  const requestedProductId = Array.isArray(params.productId)
    ? (params.productId[0] ?? '')
    : (params.productId ?? '');
  return (
    <InventoryReportDetailContent
      key={`${key}:${requestedProductId}`}
      reportKey={key}
      requestedProductId={requestedProductId}
    />
  );
}

function InventoryReportDetailContent({
  reportKey,
  requestedProductId,
}: {
  reportKey: string;
  requestedProductId: string;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const key = reportKey;
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';
  const defaults = useMemo(
    () => ({ ...defaultInventoryReportFilters(), productId: requestedProductId }),
    [requestedProductId],
  );
  const [draftFilters, setDraftFilters] = useState<InventoryReportFilters>(defaults);
  const [appliedFilters, setAppliedFilters] = useState<InventoryReportFilters>(defaults);
  const [page, setPage] = useState(1);
  const query = useMemo(
    () => inventoryReportQuery(key, appliedFilters, page),
    [appliedFilters, key, page],
  );
  const snapshotMetaKey = useMemo(() => inventoryReportSnapshotKey(key, query), [key, query]);
  const [entry, setEntry] = useState<ReportManifestEntry | null>(null);
  const [snapshot, setSnapshot] = useState<ReportSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [pdfAction, setPdfAction] = useState<'download' | 'share' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!scopeKey || !session || !key) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      setSnapshot(null);
      try {
        const [cachedManifest, cachedSnapshot] = await Promise.all([
          loadMeta<ReportsManifest>(scopeKey, 'reports.manifest'),
          loadMeta<ReportSnapshot>(scopeKey, snapshotMetaKey),
        ]);
        if (cancelled) return;
        setSnapshot(cachedSnapshot);
        let resolvedEntry =
          cachedManifest?.reports.find((report) => report.key === key) ??
          cachedSnapshot?.entry ??
          null;

        if (!resolvedEntry) {
          const freshManifest = await fetchReportsManifest(session.tenant.slug);
          await saveMeta(scopeKey, 'reports.manifest', freshManifest);
          resolvedEntry = freshManifest.reports.find((report) => report.key === key) ?? null;
        }
        if (cancelled) return;
        setEntry(resolvedEntry);
        if (!isInventoryReportKey(key)) {
          setError('This is not a supported Inventory report.');
          return;
        }
        if (!resolvedEntry) {
          setError('This report is not available for your role.');
          return;
        }

        try {
          const fresh = await fetchReport(session.tenant.slug, resolvedEntry, query);
          await Promise.all([
            saveMeta(scopeKey, snapshotMetaKey, fresh),
            saveMeta(scopeKey, `report.${key}`, { cachedAt: fresh.cachedAt }),
          ]);
          if (!cancelled) setSnapshot(fresh);
        } catch (loadError) {
          if (!cancelled) {
            const message = getApiErrorMessage(loadError);
            setError(cachedSnapshot ? `${message} Showing the saved snapshot.` : message);
          }
        }
      } catch (loadError) {
        if (!cancelled) setError(getApiErrorMessage(loadError));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [key, query, reloadToken, scopeKey, session, snapshotMetaKey]);

  const report = normalizeInventoryReportData(snapshot?.data);
  const refresh = async () => {
    if (!scopeKey || !session || !entry) {
      setReloadToken((value) => value + 1);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const fresh = await fetchReport(session.tenant.slug, entry, query);
      setSnapshot(fresh);
      await Promise.all([
        saveMeta(scopeKey, snapshotMetaKey, fresh),
        saveMeta(scopeKey, `report.${key}`, { cachedAt: fresh.cachedAt }),
      ]);
    } catch (loadError) {
      const message = getApiErrorMessage(loadError);
      setError(snapshot ? `${message} Showing the saved snapshot.` : message);
    } finally {
      setLoading(false);
    }
  };

  const applyFilters = () => {
    const message = validateInventoryReportFilters(key, draftFilters);
    if (message) {
      Alert.alert('Check the filters', message);
      return;
    }
    const nextQuery = inventoryReportQuery(key, draftFilters, 1);
    setPage(1);
    setFiltersExpanded(false);
    if (sameQuery(nextQuery, inventoryReportQuery(key, appliedFilters, page))) {
      void refresh();
    } else {
      setAppliedFilters({ ...draftFilters });
    }
  };

  const prepareStockSummaryPdf = async () => {
    if (key !== INVENTORY_REPORT_KEYS.stockSummary || !session || !entry) return null;

    const message = validateInventoryReportFilters(key, draftFilters);
    if (message) {
      Alert.alert('Check the filters', message);
      return null;
    }

    const selectedFilters = { ...draftFilters };
    const selectedQuery = inventoryReportQuery(key, selectedFilters, 1);
    const pdfParams = { ...selectedQuery };
    delete pdfParams.page;
    delete pdfParams.per_page;

    if (!sameQuery(selectedQuery, inventoryReportQuery(key, appliedFilters, 1))) {
      setPage(1);
      setAppliedFilters(selectedFilters);
    }

    return downloadReportPdf({
      tenantSlug: session.tenant.slug,
      entry,
      params: pdfParams,
      fileName: `stock-summary-${selectedFilters.asOfDate}.pdf`,
      tokenType: session.tokenType,
      token: session.token,
    });
  };

  const downloadStockSummaryPdf = async () => {
    if (pdfAction) return;
    let temporaryUri: string | null = null;
    setPdfAction('download');
    try {
      const pdf = await prepareStockSummaryPdf();
      if (!pdf) return;
      temporaryUri = pdf.uri;
      const result = await saveOfflineInvoicePdf(pdf);
      if (result.status === 'saved') {
        Alert.alert(
          'Stock summary saved',
          'The filtered PDF was saved to the folder you selected.',
        );
      } else if (result.status === 'shared') {
        Alert.alert('Stock summary ready', 'Choose where to save the filtered PDF.');
      }
    } catch (downloadError) {
      Alert.alert('Could not download PDF', getApiErrorMessage(downloadError));
    } finally {
      if (temporaryUri) {
        await cleanupOfflineInvoicePdfCacheUri(temporaryUri).catch(() => false);
      }
      setPdfAction(null);
    }
  };

  const shareStockSummaryPdf = async () => {
    if (pdfAction) return;
    let temporaryUri: string | null = null;
    setPdfAction('share');
    try {
      const pdf = await prepareStockSummaryPdf();
      if (!pdf) return;
      temporaryUri = pdf.uri;
      await shareOfflineInvoicePdf(pdf);
    } catch (shareError) {
      Alert.alert('Could not share PDF', getApiErrorMessage(shareError));
    } finally {
      if (temporaryUri) {
        await cleanupOfflineInvoicePdfCacheUri(temporaryUri).catch(() => false);
      }
      setPdfAction(null);
    }
  };

  const searchable =
    key === INVENTORY_REPORT_KEYS.stockSummary ||
    key === INVENTORY_REPORT_KEYS.lowStock ||
    key === INVENTORY_REPORT_KEYS.stockValuation;
  const supportsCategory = key !== INVENTORY_REPORT_KEYS.binCard;
  const supportsProduct =
    key === INVENTORY_REPORT_KEYS.stockMovement || key === INVENTORY_REPORT_KEYS.binCard;

  return (
    <Screen>
      <AppHeader
        back
        title={entry?.description ?? 'Inventory report'}
        subtitle={
          snapshot
            ? `Updated ${new Date(snapshot.cachedAt).toLocaleString()}`
            : loading
              ? 'Loading latest stock data'
              : 'Not cached'
        }
        action={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh report"
            disabled={loading}
            onPress={() => void refresh()}
            style={styles.headerAction}
          >
            <RefreshCw size={18} color={colors.primary} />
          </Pressable>
        }
      />

      <View style={styles.snapshotNotice}>
        <View style={styles.snapshotDot} />
        <Text style={styles.snapshotText}>
          Read-only inventory snapshot · available offline after loading
        </Text>
      </View>

      <View style={styles.filterCard}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: filtersExpanded }}
          onPress={() => setFiltersExpanded((expanded) => !expanded)}
          style={styles.filterToggle}
        >
          <View style={styles.filterIcon}>
            <Filter size={17} color={colors.primary} />
          </View>
          <View style={styles.filterCopy}>
            <Text style={styles.filterTitle}>Report filters</Text>
            <Text style={styles.filterSubtitle}>{filterSummary(key, appliedFilters)}</Text>
          </View>
          {filtersExpanded ? (
            <ChevronUp size={18} color={colors.inkMuted} />
          ) : (
            <ChevronDown size={18} color={colors.inkMuted} />
          )}
        </Pressable>

        {filtersExpanded ? (
          <View style={styles.filterBody}>
            {inventoryReportDateMode(key) === 'as-of' ? (
              <DateField
                label="As of"
                title="Inventory report date"
                value={draftFilters.asOfDate}
                onChange={(asOfDate) => setDraftFilters((current) => ({ ...current, asOfDate }))}
                clearable={false}
                maximumDate={defaults.toDate}
              />
            ) : (
              <View style={styles.dateRow}>
                <DateField
                  label="From"
                  title="Report start date"
                  value={draftFilters.fromDate}
                  onChange={(fromDate) => setDraftFilters((current) => ({ ...current, fromDate }))}
                  clearable={false}
                  maximumDate={draftFilters.toDate || defaults.toDate}
                />
                <DateField
                  label="To"
                  title="Report end date"
                  value={draftFilters.toDate}
                  onChange={(toDate) => setDraftFilters((current) => ({ ...current, toDate }))}
                  clearable={false}
                  minimumDate={draftFilters.fromDate || undefined}
                  maximumDate={defaults.toDate}
                />
              </View>
            )}

            {searchable ? (
              <View style={styles.searchGroup}>
                <Text style={styles.fieldLabel}>Product search</Text>
                <View style={styles.searchField}>
                  <Search size={16} color={colors.inkMuted} />
                  <TextInput
                    value={draftFilters.search}
                    onChangeText={(search) =>
                      setDraftFilters((current) => ({ ...current, search }))
                    }
                    placeholder="Name or SKU"
                    placeholderTextColor={colors.inkMuted}
                    returnKeyType="search"
                    onSubmitEditing={applyFilters}
                    style={styles.searchInput}
                  />
                  {draftFilters.search ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Clear search"
                      onPress={() => setDraftFilters((current) => ({ ...current, search: '' }))}
                    >
                      <X size={15} color={colors.inkMuted} />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ) : null}

            <View style={styles.optionRowFields}>
              {supportsCategory ? (
                <OptionField
                  label="Category"
                  value={draftFilters.categoryId}
                  options={report.categories}
                  emptyLabel="All categories"
                  onChange={(categoryId) =>
                    setDraftFilters((current) => ({ ...current, categoryId }))
                  }
                />
              ) : null}
              {supportsProduct ? (
                <OptionField
                  label="Product"
                  value={draftFilters.productId}
                  options={report.products}
                  emptyLabel={
                    key === INVENTORY_REPORT_KEYS.binCard
                      ? 'First available product'
                      : 'All products'
                  }
                  onChange={(productId) =>
                    setDraftFilters((current) => ({ ...current, productId }))
                  }
                />
              ) : null}
            </View>

            {key === INVENTORY_REPORT_KEYS.stockSummary ? (
              <ChoiceChips
                label="Stock status"
                value={draftFilters.stockStatus}
                choices={[
                  { value: 'all', label: 'All' },
                  { value: 'in_stock', label: 'In stock' },
                  { value: 'low_stock', label: 'Low' },
                  { value: 'out_of_stock', label: 'Out' },
                ]}
                onChange={(stockStatus) =>
                  setDraftFilters((current) => ({ ...current, stockStatus }))
                }
              />
            ) : null}
            {key === INVENTORY_REPORT_KEYS.lowStock ? (
              <ChoiceChips
                label="Alert level"
                value={draftFilters.alertType}
                choices={[
                  { value: 'all', label: 'All' },
                  { value: 'critical', label: 'Critical' },
                  { value: 'low', label: 'Warning' },
                  { value: 'out_of_stock', label: 'Out' },
                ]}
                onChange={(alertType) => setDraftFilters((current) => ({ ...current, alertType }))}
              />
            ) : null}
            {key === INVENTORY_REPORT_KEYS.stockValuation ? (
              <>
                <ChoiceChips
                  label="Valuation method"
                  value={draftFilters.valuationMethod}
                  choices={[
                    { value: 'weighted_average', label: 'Weighted average' },
                    { value: 'fifo', label: 'FIFO' },
                  ]}
                  onChange={(valuationMethod) =>
                    setDraftFilters((current) => ({ ...current, valuationMethod }))
                  }
                />
                <ChoiceChips
                  label="Group records by"
                  value={draftFilters.groupBy}
                  choices={[
                    { value: 'product', label: 'Product' },
                    { value: 'category', label: 'Category' },
                  ]}
                  onChange={(groupBy) => setDraftFilters((current) => ({ ...current, groupBy }))}
                />
              </>
            ) : null}
            {key === INVENTORY_REPORT_KEYS.stockMovement ? (
              <ChoiceChips
                label="Movement"
                value={draftFilters.movementType}
                choices={[
                  { value: 'all', label: 'All' },
                  { value: 'in', label: 'Stock in' },
                  { value: 'out', label: 'Stock out' },
                ]}
                onChange={(movementType) =>
                  setDraftFilters((current) => ({ ...current, movementType }))
                }
              />
            ) : null}
            <Button
              label={loading ? 'Applying filters...' : 'Apply filters'}
              disabled={loading}
              onPress={applyFilters}
              style={styles.applyButton}
            />
          </View>
        ) : null}
      </View>

      {key === INVENTORY_REPORT_KEYS.stockSummary ? (
        <View style={styles.pdfActions}>
          <Button
            label={pdfAction === 'download' ? 'Preparing...' : 'Download PDF'}
            loading={pdfAction === 'download'}
            disabled={!entry || loading || pdfAction !== null}
            onPress={() => void downloadStockSummaryPdf()}
            style={styles.pdfAction}
          />
          <Button
            label={pdfAction === 'share' ? 'Preparing...' : 'Share PDF'}
            loading={pdfAction === 'share'}
            disabled={!entry || loading || pdfAction !== null}
            variant="secondary"
            onPress={() => void shareStockSummaryPdf()}
            style={styles.pdfAction}
          />
        </View>
      ) : null}

      {error ? (
        <View style={styles.error}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
      {snapshot ? (
        <InventoryReportView reportKey={key} data={snapshot.data} currency={currency} />
      ) : (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>
            {loading ? 'Loading the latest inventory report…' : 'No saved report is available yet.'}
          </Text>
        </View>
      )}

      {snapshot && report.pagination.lastPage > 1 ? (
        <View style={styles.pagination}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous report page"
            disabled={page <= 1 || loading}
            onPress={() => setPage((current) => Math.max(1, current - 1))}
            style={[styles.pageButton, (page <= 1 || loading) && styles.disabled]}
          >
            <ChevronLeft size={17} color={colors.primary} />
          </Pressable>
          <View style={styles.pageCopy}>
            <Text style={styles.pageTitle}>
              Page {report.pagination.currentPage} of {report.pagination.lastPage}
            </Text>
            <Text style={styles.pageMeta}>
              {report.pagination.from}–{report.pagination.to} of {report.pagination.total}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next report page"
            disabled={page >= report.pagination.lastPage || loading}
            onPress={() => setPage((current) => Math.min(report.pagination.lastPage, current + 1))}
            style={[
              styles.pageButton,
              (page >= report.pagination.lastPage || loading) && styles.disabled,
            ]}
          >
            <ChevronRight size={17} color={colors.primary} />
          </Pressable>
        </View>
      ) : null}

      <Button
        label={snapshot ? 'Refresh report' : entry ? 'Load report' : 'Try again'}
        loading={loading}
        disabled={!session}
        onPress={() => void refresh()}
        style={styles.refreshButton}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    headerAction: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
    },
    snapshotNotice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      marginTop: 9,
      paddingHorizontal: 4,
    },
    snapshotDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.secondary },
    snapshotText: { flex: 1, color: colors.inkMuted, fontSize: 9, lineHeight: 14 },
    filterCard: {
      marginVertical: 13,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    filterToggle: {
      minHeight: 66,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      padding: 13,
    },
    filterIcon: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    filterCopy: { flex: 1 },
    filterTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
    filterSubtitle: { color: colors.inkMuted, fontSize: 9, marginTop: 3 },
    filterBody: {
      padding: 13,
      paddingTop: 4,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    dateRow: { flexDirection: 'row', gap: 9 },
    fieldLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '800', marginBottom: 6 },
    searchGroup: { marginTop: 12 },
    searchField: {
      minHeight: 45,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.canvas,
    },
    searchInput: { flex: 1, color: colors.ink, fontSize: 12, paddingVertical: 0 },
    optionRowFields: { flexDirection: 'row', gap: 9, marginTop: 12 },
    optionGroup: { flex: 1, minWidth: 0 },
    optionField: {
      minHeight: 45,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingHorizontal: 11,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.canvas,
    },
    optionValue: { flex: 1, color: colors.ink, fontSize: 10, fontWeight: '700' },
    modalBackdrop: {
      flex: 1,
      justifyContent: 'center',
      padding: 22,
      backgroundColor: 'rgba(9,13,22,0.55)',
    },
    modalSheet: {
      maxHeight: '74%',
      padding: 15,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    modalHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
    modalTitle: { flex: 1, color: colors.ink, fontSize: 15, fontWeight: '900' },
    modalClose: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.canvas,
    },
    optionRow: {
      minHeight: 46,
      justifyContent: 'center',
      paddingHorizontal: 12,
      borderRadius: radius.sm,
    },
    optionRowSelected: { backgroundColor: colors.primarySoft },
    optionRowText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
    optionRowTextSelected: { color: colors.primary, fontWeight: '900' },
    modalSearch: {
      minHeight: 43,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 7,
      paddingHorizontal: 11,
      borderRadius: radius.sm,
      backgroundColor: colors.canvas,
    },
    modalSearchInput: { flex: 1, color: colors.ink, fontSize: 11, paddingVertical: 0 },
    noOptions: {
      color: colors.inkMuted,
      fontSize: 11,
      textAlign: 'center',
      paddingVertical: 24,
    },
    choiceGroup: { marginTop: 13 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
    chip: {
      minHeight: 34,
      justifyContent: 'center',
      paddingHorizontal: 11,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.canvas,
    },
    chipSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    chipText: { color: colors.inkMuted, fontSize: 9, fontWeight: '800' },
    chipTextSelected: { color: colors.primary },
    applyButton: { minHeight: 48, marginTop: 15 },
    pdfActions: { flexDirection: 'row', gap: 10, marginBottom: 14 },
    pdfAction: { flex: 1, minHeight: 50, paddingHorizontal: 8 },
    error: {
      padding: 12,
      marginBottom: 11,
      borderRadius: radius.md,
      backgroundColor: colors.dangerSoft,
    },
    errorText: { color: colors.danger, fontSize: 11, lineHeight: 17 },
    empty: { padding: 30, alignItems: 'center' },
    emptyText: { color: colors.inkMuted, fontSize: 12, textAlign: 'center' },
    pagination: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginTop: 5,
      padding: 10,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    pageButton: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
    },
    pageCopy: { flex: 1, alignItems: 'center' },
    pageTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
    pageMeta: { color: colors.inkMuted, fontSize: 9, marginTop: 2 },
    disabled: { opacity: 0.4 },
    refreshButton: { marginTop: 14 },
  });
