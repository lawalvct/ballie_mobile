import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  MapPin,
  Package,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AmountField } from '@/components/ui/AmountField';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { DateField } from '@/components/ui/DateField';
import { FormField } from '@/components/ui/FormField';
import { Screen } from '@/components/ui/Screen';
import {
  getRecord,
  listRecords,
  saveOfflineCreateOnlyRecord,
  type LocalRecord,
} from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import {
  buildPhysicalStockPayload,
  isCountableProduct,
  physicalStockDifference,
  physicalStockDifferenceLabel,
  validatePhysicalStockForm,
  type PhysicalStockLine,
} from '@/features/inventory/physical-stock-form';
import { formatStockQuantity } from '@/features/inventory/product-stock-display';
import { recordName } from '@/features/records/record-config';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { localDateOf, toCalendarDate } from '@/utils/calendar-date';

type LocationOption = { id: string; label: string; detail: string };

function relationKey(record: LocalRecord): string | null {
  const value = record.serverId ?? record.data.id;
  return value == null || String(value).trim() === '' ? null : String(value);
}

function relationSyncUuid(records: LocalRecord[], syncUuid: unknown, serverId: unknown): string {
  const direct = String(syncUuid ?? '').trim();
  if (direct) return direct;
  const id = String(serverId ?? '').trim();
  return records.find((record) => relationKey(record) === id)?.syncUuid ?? '';
}

function productStock(product: LocalRecord | undefined): number {
  const value = Number(
    product?.data.current_stock ?? product?.data.stock_quantity ?? product?.data.quantity ?? 0,
  );
  return Number.isFinite(value) ? value : 0;
}

function LocationField({
  disabled,
  onChange,
  options,
  value,
}: {
  disabled: boolean;
  onChange: (value: string) => void;
  options: LocationOption[];
  value: string;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const selected = options.find((option) => option.id === value) ?? options[0];
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return needle
      ? options.filter((option) =>
          `${option.label} ${option.detail}`.toLocaleLowerCase().includes(needle),
        )
      : options;
  }, [options, search]);
  const close = () => {
    setOpen(false);
    setSearch('');
  };

  return (
    <View style={styles.selectionGroup}>
      <Text style={styles.fieldLabel}>Stock location</Text>
      <Pressable
        accessibilityLabel={`Stock location: ${selected.label}`}
        accessibilityRole="button"
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.selectionField,
          disabled && styles.disabled,
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.selectionIcon}>
          <MapPin size={18} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text numberOfLines={1} style={styles.selectionValue}>
            {selected.label}
          </Text>
          <Text numberOfLines={1} style={styles.selectionDetail}>
            {selected.detail}
          </Text>
        </View>
        <ChevronDown size={18} color={colors.inkMuted} />
      </Pressable>

      <Modal transparent animationType="fade" visible={open} onRequestClose={close}>
        <Pressable
          accessibilityLabel="Close location picker"
          onPress={close}
          style={styles.backdrop}
        >
          <Pressable onPress={() => {}} style={styles.selectorSheet}>
            <View style={styles.selectorHeader}>
              <View style={styles.flex}>
                <Text style={styles.selectorTitle}>Choose stock location</Text>
                <Text style={styles.selectorSubtitle}>
                  {options.length} choices available offline
                </Text>
              </View>
              <Pressable accessibilityLabel="Close" onPress={close} style={styles.iconButton}>
                <X size={19} color={colors.ink} />
              </Pressable>
            </View>
            <View style={styles.searchBox}>
              <Search size={17} color={colors.inkMuted} />
              <TextInput
                autoCapitalize="none"
                autoFocus
                onChangeText={setSearch}
                placeholder="Search locations"
                placeholderTextColor={colors.inkMuted}
                style={styles.searchInput}
                value={search}
              />
              {search ? (
                <Pressable accessibilityLabel="Clear search" onPress={() => setSearch('')}>
                  <X size={17} color={colors.inkMuted} />
                </Pressable>
              ) : null}
            </View>
            <FlatList
              contentContainerStyle={styles.optionListContent}
              data={filtered}
              keyboardShouldPersistTaps="handled"
              keyExtractor={(option) => option.id || 'all-stock'}
              ListEmptyComponent={
                <Text style={styles.emptyPicker}>No matching stock location found.</Text>
              }
              renderItem={({ item }) => (
                <Pressable
                  accessibilityState={{ selected: item.id === value }}
                  onPress={() => {
                    onChange(item.id);
                    close();
                  }}
                  style={({ pressed }) => [
                    styles.optionRow,
                    item.id === value && styles.optionSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.optionIcon}>
                    <MapPin size={17} color={colors.primary} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.optionTitle}>{item.label}</Text>
                    <Text style={styles.optionDetail}>{item.detail}</Text>
                  </View>
                  {item.id === value ? <Check size={18} color={colors.primary} /> : null}
                </Pressable>
              )}
              style={styles.optionList}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

export function PhysicalStockComposerScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ syncUuid?: string | string[] }>();
  const syncUuid = Array.isArray(params.syncUuid) ? params.syncUuid[0] : params.syncUuid;
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const today = useMemo(() => localDateOf(), []);
  const [record, setRecord] = useState<LocalRecord | null>(null);
  const [products, setProducts] = useState<LocalRecord[]>([]);
  const [locations, setLocations] = useState<LocalRecord[]>([]);
  const [date, setDate] = useState(today);
  const [reference, setReference] = useState('');
  const [remarks, setRemarks] = useState('');
  const [locationUuid, setLocationUuid] = useState('');
  const [lines, setLines] = useState<PhysicalStockLine[]>([]);
  const [expandedLines, setExpandedLines] = useState<string[]>([]);
  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [loading, setLoading] = useState(Boolean(syncUuid && scopeKey));
  const [loadError, setLoadError] = useState('');
  const [savingAction, setSavingAction] = useState<'draft' | 'submit' | null>(null);
  const canPush = bootstrap?.sync.pushable_tables.includes('physical_stock_vouchers') === true;
  const canEdit = canPush && record?.syncStatus !== 'synced';
  const changedSinceCaptureCount = Number(record?.data.changed_since_capture_count ?? 0);

  useEffect(() => {
    if (!scopeKey) return;
    let active = true;

    void Promise.resolve()
      .then(() => {
        if (!active) return null;
        setLoading(Boolean(syncUuid));
        setLoadError('');
        return Promise.all([
          listRecords(scopeKey, 'products', '', 5000),
          listRecords(scopeKey, 'stock_locations', '', 500),
          listRecords(scopeKey, 'physical_stock_entries', '', 10000),
          syncUuid
            ? getRecord(scopeKey, 'physical_stock_vouchers', syncUuid)
            : Promise.resolve(null),
        ]);
      })
      .then((result) => {
        if (!result) return;
        const [savedProducts, savedLocations, savedEntries, found] = result;
        if (!active) return;
        setProducts(savedProducts);
        setLocations(savedLocations);
        setRecord(found);
        if (!syncUuid || !found) {
          if (syncUuid && !found) setLoadError('This physical count is no longer on this device.');
          return;
        }

        setDate(toCalendarDate(found.data.voucher_date ?? today));
        setReference(String(found.data.reference_number ?? ''));
        setRemarks(String(found.data.remarks ?? ''));
        setLocationUuid(
          relationSyncUuid(
            savedLocations,
            found.data.stock_location_sync_uuid,
            found.data.stock_location_id,
          ),
        );

        const inlineItems = Array.isArray(found.data.items)
          ? (found.data.items as Record<string, unknown>[])
          : [];
        const childItems = found.serverId
          ? savedEntries
              .filter(
                (entry) =>
                  String(entry.data.physical_stock_voucher_id ?? '') === String(found.serverId),
              )
              .map((entry) => entry.data)
          : [];
        const loadedLines = (inlineItems.length ? inlineItems : childItems).flatMap((item) => {
          const product =
            savedProducts.find(
              (candidate) => candidate.syncUuid === String(item.product_sync_uuid ?? ''),
            ) ??
            savedProducts.find(
              (candidate) => relationKey(candidate) === String(item.product_id ?? ''),
            );
          const productSyncUuid = product?.syncUuid ?? String(item.product_sync_uuid ?? '');
          if (!productSyncUuid) return [];
          return [
            {
              productSyncUuid,
              name: recordName(
                'products',
                product?.data ?? { name: item.product_name ?? item.name ?? 'Product' },
              ),
              bookQuantity: Number(
                item.observed_book_quantity ?? item.book_quantity ?? productStock(product),
              ),
              physicalQuantity: String(item.physical_quantity ?? ''),
              batchNumber: String(item.batch_number ?? ''),
              expiryDate: toCalendarDate(item.expiry_date),
              remarks: String(item.remarks ?? ''),
            } satisfies PhysicalStockLine,
          ];
        });
        setLines(loadedLines);
        setExpandedLines(
          loadedLines
            .filter((line) => line.batchNumber || line.expiryDate || line.remarks)
            .map((line) => line.productSyncUuid),
        );
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadError(
          error instanceof Error ? error.message : 'The saved physical count could not be opened.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [scopeKey, syncUuid, today]);

  const locationOptions = useMemo<LocationOption[]>(
    () => [
      { id: '', label: 'All stock', detail: 'No specific warehouse or store' },
      ...locations
        .filter((location) => location.data.is_active !== false && location.data.is_active !== 0)
        .map((location) => ({
          id: location.syncUuid,
          label: String(location.data.name ?? 'Stock location'),
          detail: [
            location.data.code ? String(location.data.code) : null,
            location.data.is_main ? 'Main location' : String(location.data.type ?? ''),
          ]
            .filter(Boolean)
            .join(' · '),
        }))
        .sort((left, right) => left.label.localeCompare(right.label)),
    ],
    [locations],
  );

  const countableProducts = useMemo(
    () =>
      products
        .filter((product) => isCountableProduct(product.data))
        .sort((left, right) =>
          recordName('products', left.data).localeCompare(recordName('products', right.data)),
        ),
    [products],
  );

  const filteredProducts = useMemo(() => {
    const needle = productSearch.trim().toLocaleLowerCase();
    if (!needle) return countableProducts;
    return countableProducts.filter((product) =>
      [
        product.data.name,
        product.data.sku,
        product.data.barcode,
        product.data.brand,
        product.data.category_name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase()
        .includes(needle),
    );
  }, [countableProducts, productSearch]);

  const varianceSummary = useMemo(() => {
    let counted = 0;
    let matched = 0;
    let shortages = 0;
    let surpluses = 0;
    lines.forEach((line) => {
      const difference = physicalStockDifference(line);
      if (difference == null) return;
      counted += 1;
      if (Math.abs(difference) < 0.0001) matched += 1;
      else if (difference < 0) shortages += 1;
      else surpluses += 1;
    });
    return { counted, matched, shortages, surpluses };
  }, [lines]);

  const updateLine = (index: number, values: Partial<PhysicalStockLine>) => {
    setLines((current) =>
      current.map((line, position) => (position === index ? { ...line, ...values } : line)),
    );
  };

  const toggleLine = (productSyncUuid: string) => {
    setExpandedLines((current) =>
      current.includes(productSyncUuid)
        ? current.filter((value) => value !== productSyncUuid)
        : [...current, productSyncUuid],
    );
  };

  const addProduct = (product: LocalRecord) => {
    if (lines.some((line) => line.productSyncUuid === product.syncUuid)) return;
    setLines((current) => [
      ...current,
      {
        productSyncUuid: product.syncUuid,
        name: recordName('products', product.data),
        bookQuantity: productStock(product),
        physicalQuantity: '',
        batchNumber: '',
        expiryDate: '',
        remarks: '',
      },
    ]);
  };

  const closeProductPicker = () => {
    setProductPickerOpen(false);
    setProductSearch('');
  };

  const save = async (action: 'draft' | 'submit') => {
    if (!scopeKey || !canEdit || savingAction) return;
    const validation = validatePhysicalStockForm({ date, lines });
    if (validation) {
      Alert.alert('Check physical count', validation);
      return;
    }

    setSavingAction(action);
    try {
      await saveOfflineCreateOnlyRecord({
        scopeKey,
        table: 'physical_stock_vouchers',
        data: buildPhysicalStockPayload({
          date,
          reference,
          remarks,
          locationSyncUuid: locationUuid,
          clientCountNumber: record?.data.client_count_number,
          submitForApproval: action === 'submit',
          lines,
        }),
        syncUuid: record?.syncUuid,
      });
      router.back();
      void sync();
    } catch (error) {
      Alert.alert(
        'Could not save count',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setSavingAction(null);
    }
  };

  const confirmSubmit = () => {
    Alert.alert(
      'Submit count for approval?',
      'The count will be queued offline and marked pending when it syncs. Stock changes only after final approval on the web.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Submit',
          onPress: () => void save('submit'),
        },
      ],
    );
  };

  const header = (
    <AppHeader
      back
      title={record ? 'Review physical count' : 'New physical count'}
      subtitle="Enter actual quantities; Ballie calculates the adjustment"
      action={record ? <SyncStatusBadge status={record.syncStatus} /> : undefined}
    />
  );

  if (loading) {
    return (
      <Screen>
        {header}
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingTitle}>Opening physical count</Text>
          <Text style={styles.loadingText}>Reading the saved count and product lines.</Text>
        </View>
      </Screen>
    );
  }

  if (loadError && syncUuid && !record) {
    return (
      <Screen>
        {header}
        <View style={styles.loadingState}>
          <AlertTriangle size={34} color={colors.danger} />
          <Text style={styles.loadingTitle}>Count could not be opened</Text>
          <Text style={styles.loadingText}>{loadError}</Text>
          <Button
            label="Back to physical stock"
            onPress={() => router.back()}
            style={styles.backButton}
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen contentContainerStyle={styles.content}>
      {header}

      <View style={styles.workflowHero}>
        <View style={styles.workflowHeroTop}>
          <View style={styles.workflowHeroIcon}>
            <ClipboardCheck size={25} color={colors.white} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.workflowEyebrow}>STOCK RECONCILIATION</Text>
            <Text style={styles.workflowHeroTitle}>Count what is physically available</Text>
          </View>
          <View style={styles.draftPill}>
            <Text style={styles.draftPillText}>DRAFT</Text>
          </View>
        </View>
        <Text style={styles.workflowHeroText}>
          Enter the actual quantity you counted. Shortage or surplus is calculated automatically.
        </Text>
        <Text style={styles.workflowHeroHint}>
          Saving does not change stock. Approval remains on the web for control and review.
        </Text>
      </View>

      {!canEdit ? (
        <View style={styles.notice}>
          <View style={styles.noticeIcon}>
            <AlertTriangle size={17} color={colors.warning} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.noticeTitle}>Read-only mobile copy</Text>
            <Text style={styles.noticeText}>
              This count has synced. Review or approve the draft on the web before stock changes.
            </Text>
          </View>
        </View>
      ) : null}

      {changedSinceCaptureCount > 0 ? (
        <View style={[styles.notice, styles.changeNotice]}>
          <View style={styles.noticeIcon}>
            <AlertTriangle size={17} color={colors.danger} />
          </View>
          <View style={styles.flex}>
            <Text style={[styles.noticeTitle, styles.changeNoticeText]}>Book stock changed</Text>
            <Text style={[styles.noticeText, styles.changeNoticeText]}>
              {changedSinceCaptureCount.toLocaleString()} product
              {changedSinceCaptureCount === 1 ? '' : 's'} changed between capture and sync. Review
              the server draft before approval.
            </Text>
          </View>
        </View>
      ) : null}

      <View style={styles.card}>
        <View style={styles.cardHeading}>
          <View style={styles.cardIcon}>
            <ClipboardCheck size={19} color={colors.primary} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.cardTitle}>Count details</Text>
            <Text style={styles.cardSubtitle}>Date, location and audit reference</Text>
          </View>
        </View>
        <View pointerEvents={canEdit ? 'auto' : 'none'} style={!canEdit && styles.disabled}>
          <DateField
            clearable={false}
            label="Count date"
            maximumDate={today}
            onChange={setDate}
            title="Choose physical count date"
            value={date}
          />
        </View>
        <FormField
          editable={canEdit}
          label="Reference number (optional)"
          maxLength={100}
          onChangeText={setReference}
          placeholder="Store sheet, audit or count reference"
          value={reference}
        />
        <LocationField
          disabled={!canEdit}
          onChange={setLocationUuid}
          options={locationOptions}
          value={locationUuid}
        />
        <Text style={styles.locationHint}>
          {locationUuid
            ? 'The server rechecks book stock for this location when the draft syncs.'
            : 'Use all stock when the count is not limited to a specific location.'}
        </Text>
        <FormField
          editable={canEdit}
          label="Count remarks (optional)"
          maxLength={1000}
          multiline
          onChangeText={setRemarks}
          placeholder="Explain the count scope or unusual circumstances"
          style={styles.compactMultiline}
          value={remarks}
        />
      </View>

      <View style={styles.sectionHeader}>
        <View style={styles.flex}>
          <Text style={styles.sectionTitle}>Counted products</Text>
          <Text style={styles.sectionSubtitle}>
            {lines.length
              ? `${varianceSummary.counted} of ${lines.length} quantities entered`
              : 'Add stock-tracked products saved on this device'}
          </Text>
        </View>
        {canEdit ? (
          <Pressable
            accessibilityLabel="Add product to physical count"
            onPress={() => setProductPickerOpen(true)}
            style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
          >
            <Plus size={16} color={colors.white} />
            <Text style={styles.addButtonText}>Add product</Text>
          </Pressable>
        ) : null}
      </View>

      {!lines.length ? (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <Package size={28} color={colors.primary} />
          </View>
          <Text style={styles.emptyTitle}>No products counted yet</Text>
          <Text style={styles.emptyText}>
            Search the offline catalogue, add each product, then enter the actual quantity counted.
          </Text>
          {canEdit ? (
            <Button
              label="Choose a product"
              onPress={() => setProductPickerOpen(true)}
              style={styles.emptyButton}
              variant="secondary"
            />
          ) : null}
        </View>
      ) : null}

      {lines.map((line, index) => {
        const difference = physicalStockDifference(line);
        const expanded = expandedLines.includes(line.productSyncUuid);
        const sku = String(
          products.find((product) => product.syncUuid === line.productSyncUuid)?.data.sku ?? '',
        ).trim();
        const differenceTone =
          difference == null || Math.abs(difference) < 0.0001
            ? 'neutral'
            : difference > 0
              ? 'surplus'
              : 'shortage';
        return (
          <View key={line.productSyncUuid} style={styles.lineCard}>
            <View style={styles.lineHeader}>
              <View style={styles.lineIcon}>
                <Package size={19} color={colors.primary} />
              </View>
              <View style={styles.flex}>
                <Text numberOfLines={1} style={styles.lineTitle}>
                  {line.name}
                </Text>
                <Text numberOfLines={1} style={styles.lineMeta}>
                  {[sku ? `SKU ${sku}` : null, `Book ${formatStockQuantity(line.bookQuantity)}`]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              {canEdit ? (
                <Pressable
                  accessibilityLabel={`Remove ${line.name}`}
                  onPress={() =>
                    setLines((current) => current.filter((_, position) => position !== index))
                  }
                  style={styles.deleteButton}
                >
                  <Trash2 size={17} color={colors.danger} />
                </Pressable>
              ) : null}
            </View>

            <View style={styles.quantityHeader}>
              <Text style={styles.quantityInstruction}>Enter what you physically counted</Text>
              {canEdit ? (
                <Pressable
                  accessibilityLabel={`Use book quantity for ${line.name}`}
                  onPress={() => updateLine(index, { physicalQuantity: String(line.bookQuantity) })}
                >
                  <Text style={styles.useBookText}>Use book quantity</Text>
                </Pressable>
              ) : null}
            </View>
            <AmountField
              editable={canEdit}
              label="Physical quantity *"
              onChangeText={(physicalQuantity) => updateLine(index, { physicalQuantity })}
              placeholder="0"
              value={line.physicalQuantity}
            />

            <View
              style={[
                styles.differenceCard,
                differenceTone === 'surplus' && styles.differenceSurplus,
                differenceTone === 'shortage' && styles.differenceShortage,
              ]}
            >
              <View
                style={[
                  styles.differenceDot,
                  differenceTone === 'surplus' && styles.differenceDotSurplus,
                  differenceTone === 'shortage' && styles.differenceDotShortage,
                ]}
              />
              <View style={styles.flex}>
                <Text style={styles.differenceLabel}>CALCULATED DIFFERENCE</Text>
                <Text
                  style={[
                    styles.differenceValue,
                    differenceTone === 'surplus' && styles.differenceValueSurplus,
                    differenceTone === 'shortage' && styles.differenceValueShortage,
                  ]}
                >
                  {physicalStockDifferenceLabel(line)}
                </Text>
              </View>
            </View>

            <Pressable
              accessibilityLabel={`${expanded ? 'Hide' : 'Show'} batch, expiry and line note for ${line.name}`}
              accessibilityState={{ expanded }}
              onPress={() => toggleLine(line.productSyncUuid)}
              style={styles.moreButton}
            >
              <Text style={styles.moreButtonText}>
                {expanded ? 'Hide optional details' : 'Batch, expiry & note'}
              </Text>
              {expanded ? (
                <ChevronUp size={16} color={colors.primary} />
              ) : (
                <ChevronDown size={16} color={colors.primary} />
              )}
            </Pressable>

            {expanded ? (
              <View style={styles.lineDetails}>
                <FormField
                  editable={canEdit}
                  label="Batch number (optional)"
                  maxLength={100}
                  onChangeText={(batchNumber) => updateLine(index, { batchNumber })}
                  placeholder="Batch or lot number"
                  value={line.batchNumber}
                />
                <View pointerEvents={canEdit ? 'auto' : 'none'} style={!canEdit && styles.disabled}>
                  <DateField
                    label="Expiry date (optional)"
                    onChange={(expiryDate) => updateLine(index, { expiryDate })}
                    title={`${line.name} expiry date`}
                    value={line.expiryDate}
                  />
                </View>
                <FormField
                  editable={canEdit}
                  label="Line remarks (optional)"
                  maxLength={500}
                  multiline
                  onChangeText={(lineRemarks) => updateLine(index, { remarks: lineRemarks })}
                  placeholder="Explain damage, shortage or unusual variance"
                  style={styles.compactMultiline}
                  value={line.remarks}
                />
              </View>
            ) : null}
          </View>
        );
      })}

      {lines.length ? (
        <View style={styles.summaryCard}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryValue}>{lines.length.toLocaleString()}</Text>
            <Text style={styles.summaryLabel}>PRODUCTS</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={[styles.summaryValue, styles.matchedValue]}>
              {varianceSummary.matched.toLocaleString()}
            </Text>
            <Text style={styles.summaryLabel}>MATCHED</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={[styles.summaryValue, styles.shortageValue]}>
              {varianceSummary.shortages.toLocaleString()}
            </Text>
            <Text style={styles.summaryLabel}>SHORTAGES</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={[styles.summaryValue, styles.surplusValue]}>
              {varianceSummary.surpluses.toLocaleString()}
            </Text>
            <Text style={styles.summaryLabel}>SURPLUSES</Text>
          </View>
        </View>
      ) : null}

      {canEdit ? (
        <View style={styles.saveArea}>
          <View style={styles.saveActions}>
            <Button
              disabled={savingAction !== null || !lines.length}
              label="Save draft"
              loading={savingAction === 'draft'}
              onPress={() => void save('draft')}
              style={styles.saveHalf}
              variant="secondary"
            />
            <Button
              disabled={savingAction !== null || !lines.length}
              label="Submit for approval"
              loading={savingAction === 'submit'}
              onPress={confirmSubmit}
              style={styles.saveHalf}
            />
          </View>
          <Text style={styles.saveHint}>
            Both work offline · submission waits for final approval on the web
          </Text>
        </View>
      ) : null}

      <Modal
        transparent
        animationType="slide"
        visible={productPickerOpen}
        onRequestClose={closeProductPicker}
      >
        <Pressable
          accessibilityLabel="Close product picker"
          onPress={closeProductPicker}
          style={styles.backdrop}
        >
          <Pressable onPress={() => {}} style={styles.productSheet}>
            <View style={styles.selectorHeader}>
              <View style={styles.flex}>
                <Text style={styles.selectorTitle}>Add products to count</Text>
                <Text style={styles.selectorSubtitle}>
                  {countableProducts.length} stock-tracked products available offline
                </Text>
              </View>
              <Pressable
                accessibilityLabel="Close"
                onPress={closeProductPicker}
                style={styles.iconButton}
              >
                <X size={19} color={colors.ink} />
              </Pressable>
            </View>
            <View style={styles.searchBox}>
              <Search size={18} color={colors.inkMuted} />
              <TextInput
                autoCapitalize="none"
                autoFocus
                onChangeText={setProductSearch}
                placeholder="Search name, SKU, barcode or brand"
                placeholderTextColor={colors.inkMuted}
                style={styles.searchInput}
                value={productSearch}
              />
              {productSearch ? (
                <Pressable accessibilityLabel="Clear search" onPress={() => setProductSearch('')}>
                  <X size={17} color={colors.inkMuted} />
                </Pressable>
              ) : null}
            </View>
            <FlatList
              contentContainerStyle={styles.optionListContent}
              data={filteredProducts}
              keyboardShouldPersistTaps="handled"
              keyExtractor={(product) => product.syncUuid}
              ListEmptyComponent={
                <View style={styles.emptyPickerWrap}>
                  <Search size={25} color={colors.inkMuted} />
                  <Text style={styles.emptyPicker}>
                    {countableProducts.length
                      ? 'No matching product found.'
                      : 'No active stock-tracked products are saved on this device.'}
                  </Text>
                </View>
              }
              renderItem={({ item: product }) => {
                const selected = lines.some((line) => line.productSyncUuid === product.syncUuid);
                const sku = String(product.data.sku ?? '').trim();
                const barcode = String(product.data.barcode ?? '').trim();
                return (
                  <Pressable
                    accessibilityLabel={`${recordName('products', product.data)}, book quantity ${formatStockQuantity(productStock(product))}`}
                    accessibilityState={{ disabled: selected }}
                    disabled={selected}
                    onPress={() => addProduct(product)}
                    style={({ pressed }) => [
                      styles.productRow,
                      selected && styles.productRowSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.productIcon}>
                      <Package size={20} color={colors.primary} />
                    </View>
                    <View style={styles.flex}>
                      <Text numberOfLines={1} style={styles.optionTitle}>
                        {recordName('products', product.data)}
                      </Text>
                      <Text numberOfLines={1} style={styles.optionDetail}>
                        {[sku ? `SKU ${sku}` : null, barcode ? `Barcode ${barcode}` : null]
                          .filter(Boolean)
                          .join(' · ') || 'No SKU or barcode'}
                      </Text>
                      <Text style={styles.productStock}>
                        Book quantity: {formatStockQuantity(productStock(product))}
                      </Text>
                    </View>
                    {selected ? (
                      <View style={styles.addedPill}>
                        <Check size={13} color={colors.secondary} />
                        <Text style={styles.addedText}>Added</Text>
                      </View>
                    ) : (
                      <View style={styles.addCircle}>
                        <Plus size={17} color={colors.primary} />
                      </View>
                    )}
                  </Pressable>
                );
              }}
              style={styles.productList}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingBottom: 50 },
    flex: { flex: 1 },
    pressed: { opacity: 0.8 },
    disabled: { opacity: 0.58 },
    loadingState: { alignItems: 'center', paddingHorizontal: 26, paddingVertical: 90 },
    loadingTitle: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 14 },
    loadingText: {
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
      marginTop: 6,
    },
    backButton: { alignSelf: 'stretch', marginTop: 18 },
    workflowHero: {
      marginTop: 12,
      padding: 18,
      borderRadius: radius.lg,
      backgroundColor: colors.primary,
      ...shadow.card,
    },
    workflowHeroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    workflowHeroIcon: {
      width: 46,
      height: 46,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.md,
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    workflowEyebrow: {
      color: 'rgba(255,255,255,0.72)',
      fontSize: 9,
      fontWeight: '800',
      letterSpacing: 1,
    },
    workflowHeroTitle: { color: colors.white, fontSize: 17, fontWeight: '900', marginTop: 3 },
    workflowHeroText: { color: colors.white, fontSize: 13, lineHeight: 20, marginTop: 14 },
    workflowHeroHint: {
      color: 'rgba(255,255,255,0.72)',
      fontSize: 11,
      lineHeight: 17,
      marginTop: 5,
    },
    draftPill: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    draftPillText: { color: colors.white, fontSize: 9, fontWeight: '900' },
    notice: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 11,
      marginTop: 10,
      padding: 14,
      borderRadius: radius.md,
      backgroundColor: colors.warningSoft,
    },
    noticeIcon: {
      width: 30,
      height: 30,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
    },
    noticeTitle: { color: colors.warningInk, fontSize: 13, fontWeight: '900' },
    noticeText: { color: colors.warningInk, fontSize: 11, lineHeight: 17, marginTop: 3 },
    changeNotice: { backgroundColor: colors.dangerSoft },
    changeNoticeText: { color: colors.danger },
    card: {
      marginTop: 16,
      padding: 16,
      paddingBottom: 2,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 17 },
    cardIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    cardTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' },
    cardSubtitle: { color: colors.inkMuted, fontSize: 11, marginTop: 3 },
    compactMultiline: { minHeight: 76 },
    selectionGroup: { marginBottom: 7 },
    fieldLabel: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 7 },
    selectionField: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    selectionIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.primarySoft,
    },
    selectionValue: { color: colors.ink, fontSize: 14, fontWeight: '800' },
    selectionDetail: { color: colors.inkMuted, fontSize: 10, marginTop: 3 },
    locationHint: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, marginBottom: 16 },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginTop: 25,
      marginBottom: 11,
    },
    sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '900' },
    sectionSubtitle: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 3 },
    addButton: {
      minHeight: 40,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 13,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
    addButtonText: { color: colors.white, fontSize: 11, fontWeight: '900' },
    emptyCard: {
      alignItems: 'center',
      padding: 24,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.border,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    emptyIcon: {
      width: 54,
      height: 54,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: { color: colors.ink, fontSize: 15, fontWeight: '900', marginTop: 13 },
    emptyText: {
      maxWidth: 290,
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
      marginTop: 5,
    },
    emptyButton: { alignSelf: 'stretch', minHeight: 48, marginTop: 16 },
    lineCard: {
      marginBottom: 12,
      padding: 15,
      paddingBottom: 6,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    lineHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 15 },
    lineIcon: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    lineTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
    lineMeta: { color: colors.inkMuted, fontSize: 10, marginTop: 4 },
    deleteButton: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.dangerSoft,
    },
    quantityHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 8,
    },
    quantityInstruction: { color: colors.inkMuted, fontSize: 10 },
    useBookText: { color: colors.primary, fontSize: 10, fontWeight: '900' },
    differenceCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      marginTop: -5,
      padding: 11,
      borderRadius: radius.md,
      backgroundColor: colors.canvas,
    },
    differenceSurplus: { backgroundColor: colors.secondarySoft },
    differenceShortage: { backgroundColor: colors.dangerSoft },
    differenceDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.inkMuted },
    differenceDotSurplus: { backgroundColor: colors.secondary },
    differenceDotShortage: { backgroundColor: colors.danger },
    differenceLabel: {
      color: colors.inkMuted,
      fontSize: 8,
      fontWeight: '900',
      letterSpacing: 0.7,
    },
    differenceValue: { color: colors.ink, fontSize: 12, fontWeight: '900', marginTop: 2 },
    differenceValueSurplus: { color: colors.secondary },
    differenceValueShortage: { color: colors.danger },
    moreButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      paddingVertical: 12,
    },
    moreButtonText: { color: colors.primary, fontSize: 11, fontWeight: '800' },
    lineDetails: { paddingTop: 15, borderTopWidth: 1, borderTopColor: colors.border },
    summaryCard: {
      flexDirection: 'row',
      alignItems: 'stretch',
      padding: 13,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    summaryItem: { flex: 1, alignItems: 'center' },
    summaryValue: { color: colors.ink, fontSize: 16, fontWeight: '900' },
    summaryLabel: { color: colors.inkMuted, fontSize: 7, fontWeight: '900', marginTop: 3 },
    summaryDivider: { width: 1, backgroundColor: colors.border },
    matchedValue: { color: colors.secondary },
    shortageValue: { color: colors.danger },
    surplusValue: { color: colors.primary },
    saveArea: { marginTop: 22 },
    saveActions: { flexDirection: 'row', gap: 10 },
    saveHalf: { flex: 1, paddingHorizontal: 8 },
    saveHint: { color: colors.inkMuted, fontSize: 10, textAlign: 'center', marginTop: 9 },
    backdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      padding: 14,
      backgroundColor: 'rgba(10,14,24,0.52)',
    },
    selectorSheet: {
      maxHeight: '72%',
      padding: 18,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    productSheet: {
      height: '82%',
      padding: 18,
      paddingBottom: 4,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    selectorHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
    selectorTitle: { color: colors.ink, fontSize: 18, fontWeight: '900' },
    selectorSubtitle: { color: colors.inkMuted, fontSize: 11, marginTop: 3 },
    iconButton: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      backgroundColor: colors.canvas,
    },
    searchBox: {
      minHeight: 50,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      paddingHorizontal: 13,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.canvas,
    },
    searchInput: { flex: 1, color: colors.ink, fontSize: 14 },
    optionList: { maxHeight: 360, marginTop: 10 },
    productList: { flex: 1, marginTop: 10 },
    optionListContent: { paddingBottom: 18 },
    optionRow: {
      minHeight: 66,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      paddingHorizontal: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    optionSelected: { backgroundColor: colors.primarySoft },
    optionIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.primarySoft,
    },
    optionTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
    optionDetail: { color: colors.inkMuted, fontSize: 10, marginTop: 3 },
    emptyPicker: { color: colors.inkMuted, fontSize: 12, textAlign: 'center', paddingVertical: 26 },
    emptyPickerWrap: { alignItems: 'center', paddingTop: 30 },
    productRow: {
      minHeight: 84,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      paddingVertical: 11,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    productRowSelected: { opacity: 0.58 },
    productIcon: {
      width: 43,
      height: 43,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
    },
    productStock: { color: colors.secondary, fontSize: 10, fontWeight: '800', marginTop: 4 },
    addedPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.secondarySoft,
    },
    addedText: { color: colors.secondary, fontSize: 10, fontWeight: '800' },
    addCircle: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
  });
