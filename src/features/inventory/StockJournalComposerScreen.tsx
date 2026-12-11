import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpFromLine,
  Check,
  ChevronDown,
  ChevronUp,
  Factory,
  MapPin,
  Package,
  PackageMinus,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { getApiErrorMessage } from '@/api/client';
import {
  postStockJournal,
  updateStockJournal,
  type StockJournalApiPayload,
} from '@/api/stock-journals';
import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AmountField } from '@/components/ui/AmountField';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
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
  buildStockJournalApiPayload,
  buildStockJournalPayload,
  emptyStockJournalErrors,
  hasStockJournalErrors,
  normalizeLinesForEntryType,
  timeFromStoredValue,
  validateStockJournalForm,
  type StockJournalFormErrors,
  type StockJournalFormValues,
  type StockJournalLine,
  type StockMovementType,
} from '@/features/inventory/stock-journal-form';
import {
  stockJournalTypeLabel,
  type StockJournalEntryType,
} from '@/features/inventory/stock-journal-list';
import { recordName } from '@/features/records/record-config';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { localDateOf, toCalendarDate } from '@/utils/calendar-date';
import { DateField } from '@/components/ui/DateField';

type SelectOption = { id: string; label: string; detail?: string };
type SelectionFieldProps = {
  label: string;
  value: string;
  placeholder: string;
  options: SelectOption[];
  helper?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
};

const entryTypes: StockJournalEntryType[] = ['adjustment', 'transfer', 'consumption', 'production'];
const entryDescriptions: Record<StockJournalEntryType, string> = {
  adjustment: 'Correct stock by recording an increase or decrease.',
  transfer: 'Move products between two stock locations.',
  consumption: 'Record materials used by your business or production team.',
  production: 'Convert raw materials into finished products.',
};
const productionShifts = ['Morning', 'Afternoon', 'Night', 'General'];

function entryIcon(type: StockJournalEntryType, color: string, size = 20): ReactNode {
  if (type === 'transfer') return <ArrowLeftRight size={size} color={color} />;
  if (type === 'consumption') return <PackageMinus size={size} color={color} />;
  if (type === 'production') return <Factory size={size} color={color} />;
  return <SlidersHorizontal size={size} color={color} />;
}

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

function numberText(value: unknown, fallback = '0'): string {
  return String(value ?? '').trim() || fallback;
}

function numberFromText(value: string): number {
  const number = Number(value.replaceAll(',', ''));
  return Number.isFinite(number) ? number : 0;
}

function serverId(record: LocalRecord | null | undefined): number | null {
  const value = Number(record?.serverId ?? record?.data.id);
  return Number.isInteger(value) && value > 0 ? value : null;
}

function SelectionField({
  label,
  value,
  placeholder,
  options,
  helper,
  disabled,
  onChange,
}: SelectionFieldProps) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const selected = options.find((option) => option.id === value);
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return needle
      ? options.filter((option) =>
          `${option.label} ${option.detail ?? ''}`.toLocaleLowerCase().includes(needle),
        )
      : options;
  }, [options, search]);
  const close = () => {
    setOpen(false);
    setSearch('');
  };

  return (
    <View style={styles.selectionGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable
        accessibilityLabel={`${label}: ${selected?.label ?? placeholder}`}
        accessibilityRole="button"
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.selectionField,
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}
      >
        <View style={styles.flex}>
          <Text numberOfLines={1} style={[styles.selectionValue, !selected && styles.placeholder]}>
            {selected?.label ?? placeholder}
          </Text>
          {selected?.detail ? <Text style={styles.selectionDetail}>{selected.detail}</Text> : null}
        </View>
        <ChevronDown size={18} color={colors.inkMuted} />
      </Pressable>
      {helper ? <Text style={styles.fieldHelper}>{helper}</Text> : null}

      <Modal transparent animationType="fade" visible={open} onRequestClose={close}>
        <Pressable accessibilityLabel={`Close ${label}`} onPress={close} style={styles.backdrop}>
          <Pressable onPress={() => {}} style={styles.selectorSheet}>
            <View style={styles.selectorHeader}>
              <View style={styles.flex}>
                <Text style={styles.selectorTitle}>Choose {label.toLocaleLowerCase()}</Text>
                <Text style={styles.selectorSubtitle}>{options.length} available offline</Text>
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
              keyExtractor={(option) => option.id}
              ListEmptyComponent={
                <Text style={styles.emptyPicker}>No matching location found.</Text>
              }
              renderItem={({ item }) => (
                <Pressable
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
                    {item.detail ? <Text style={styles.optionDetail}>{item.detail}</Text> : null}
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

export function StockJournalComposerScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ syncUuid?: string | string[] }>();
  const syncUuid = Array.isArray(params.syncUuid) ? params.syncUuid[0] : params.syncUuid;
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const [record, setRecord] = useState<LocalRecord | null>(null);
  const [products, setProducts] = useState<LocalRecord[]>([]);
  const [locations, setLocations] = useState<LocalRecord[]>([]);
  const [entryType, setEntryType] = useState<StockJournalEntryType>('adjustment');
  const [date, setDate] = useState(() => localDateOf());
  const [reference, setReference] = useState('');
  const [narration, setNarration] = useState('');
  const [fromLocation, setFromLocation] = useState('');
  const [toLocation, setToLocation] = useState('');
  const [productionBatchNumber, setProductionBatchNumber] = useState('');
  const [workOrderNumber, setWorkOrderNumber] = useState('');
  const [productionShift, setProductionShift] = useState('');
  const [machineName, setMachineName] = useState('');
  const [productionStartTime, setProductionStartTime] = useState('');
  const [productionEndTime, setProductionEndTime] = useState('');
  const [productionNotes, setProductionNotes] = useState('');
  const [productionExpanded, setProductionExpanded] = useState(false);
  const [lines, setLines] = useState<StockJournalLine[]>([]);
  const [expandedLines, setExpandedLines] = useState<string[]>([]);
  const [errors, setErrors] = useState<StockJournalFormErrors>(emptyStockJournalErrors);
  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [pickerMovement, setPickerMovement] = useState<StockMovementType>('out');
  const [savingAction, setSavingAction] = useState<'draft' | 'post' | null>(null);
  const canPush = bootstrap?.sync.pushable_tables.includes('stock_journal_entries') === true;
  const journalStatus = String(record?.data.status ?? 'draft').toLocaleLowerCase();
  const posted = journalStatus === 'posted';
  const cancelled = journalStatus === 'cancelled';
  const canEdit = canPush && !posted && !cancelled;

  useEffect(() => {
    if (!scopeKey) return;
    void Promise.all([
      listRecords(scopeKey, 'products', '', 5000),
      listRecords(scopeKey, 'stock_locations', '', 500),
      listRecords(scopeKey, 'stock_journal_entry_items', '', 10000),
      syncUuid ? getRecord(scopeKey, 'stock_journal_entries', syncUuid) : Promise.resolve(null),
    ]).then(([savedProducts, savedLocations, savedItems, found]) => {
      setProducts(savedProducts);
      setLocations(savedLocations);
      setRecord(found);
      if (!found) return;
      const requestedType = String(found.data.entry_type ?? 'adjustment') as StockJournalEntryType;
      setEntryType(entryTypes.includes(requestedType) ? requestedType : 'adjustment');
      setDate(toCalendarDate(found.data.journal_date ?? new Date()));
      setReference(String(found.data.reference_number ?? ''));
      setNarration(String(found.data.narration ?? ''));
      setFromLocation(
        relationSyncUuid(
          savedLocations,
          found.data.from_stock_location_sync_uuid,
          found.data.from_stock_location_id,
        ),
      );
      setToLocation(
        relationSyncUuid(
          savedLocations,
          found.data.to_stock_location_sync_uuid,
          found.data.to_stock_location_id,
        ),
      );
      setProductionBatchNumber(String(found.data.production_batch_number ?? ''));
      setWorkOrderNumber(String(found.data.work_order_number ?? ''));
      setProductionShift(String(found.data.production_shift ?? ''));
      setMachineName(String(found.data.machine_name ?? ''));
      setProductionStartTime(timeFromStoredValue(found.data.production_started_at));
      setProductionEndTime(timeFromStoredValue(found.data.production_ended_at));
      setProductionNotes(String(found.data.production_notes ?? ''));
      setProductionExpanded(
        Boolean(
          found.data.production_batch_number ||
          found.data.work_order_number ||
          found.data.production_shift ||
          found.data.machine_name ||
          found.data.production_started_at ||
          found.data.production_ended_at ||
          found.data.production_notes,
        ),
      );
      const inlineItems = Array.isArray(found.data.items)
        ? (found.data.items as Record<string, unknown>[])
        : [];
      const childItems = found.serverId
        ? savedItems
            .filter(
              (item) => String(item.data.stock_journal_entry_id ?? '') === String(found.serverId),
            )
            .map((item) => item.data)
        : [];
      setLines(
        (inlineItems.length ? inlineItems : childItems).flatMap((item) => {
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
              movementType: String(item.movement_type ?? 'out') === 'in' ? 'in' : 'out',
              quantity: numberText(item.quantity, '1'),
              rate: numberText(item.rate),
              batchNumber: String(item.batch_number ?? ''),
              expiryDate: toCalendarDate(item.expiry_date),
              remarks: String(item.remarks ?? ''),
            } satisfies StockJournalLine,
          ];
        }),
      );
    });
  }, [scopeKey, syncUuid]);

  const locationOptions = useMemo<SelectOption[]>(
    () =>
      locations
        .map((location) => ({
          id: location.syncUuid,
          label: String(location.data.name ?? 'Stock location'),
          detail: location.data.is_main ? 'Main location' : undefined,
        }))
        .sort((left, right) => left.label.localeCompare(right.label)),
    [locations],
  );
  const filteredProducts = useMemo(() => {
    const needle = productSearch.trim().toLocaleLowerCase();
    return products
      .filter((product) => {
        if (!needle) return true;
        return [
          product.data.name,
          product.data.sku,
          product.data.barcode,
          product.data.brand,
          product.data.category_name,
        ]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase()
          .includes(needle);
      })
      .sort((left, right) =>
        recordName('products', left.data).localeCompare(recordName('products', right.data)),
      );
  }, [productSearch, products]);

  const formValues: StockJournalFormValues = {
    entryType,
    date,
    reference,
    narration,
    fromLocation,
    toLocation,
    productionBatchNumber,
    workOrderNumber,
    productionShift,
    machineName,
    productionStartTime,
    productionEndTime,
    productionNotes,
    lines,
  };
  const totalQuantity = lines.reduce((sum, line) => sum + numberFromText(line.quantity), 0);
  const totalValue = lines.reduce(
    (sum, line) => sum + numberFromText(line.quantity) * numberFromText(line.rate),
    0,
  );
  const productionSummary = [productionBatchNumber, workOrderNumber, productionShift, machineName]
    .filter(Boolean)
    .join(' · ');

  const updateLine = (index: number, patch: Partial<StockJournalLine>) => {
    setLines((current) =>
      current.map((line, position) => (position === index ? { ...line, ...patch } : line)),
    );
    setErrors((current) => {
      const nextLines = { ...current.lines };
      delete nextLines[index];
      return { ...current, items: undefined, lines: nextLines };
    });
  };
  const selectEntryType = (type: StockJournalEntryType) => {
    setEntryType(type);
    setLines((current) => normalizeLinesForEntryType(current, type));
    setErrors(emptyStockJournalErrors());
    setPickerMovement(type === 'production' ? 'out' : type === 'adjustment' ? 'in' : 'out');
  };
  const openProductPicker = (movement?: StockMovementType) => {
    setPickerMovement(
      movement ?? (entryType === 'production' ? 'out' : entryType === 'adjustment' ? 'in' : 'out'),
    );
    setProductPickerOpen(true);
  };
  const closeProductPicker = () => {
    setProductPickerOpen(false);
    setProductSearch('');
  };
  const addProduct = (product: LocalRecord) => {
    if (lines.some((line) => line.productSyncUuid === product.syncUuid)) return;
    const output = entryType === 'production' && pickerMovement === 'in';
    const rate = output
      ? (product.data.sales_rate ?? product.data.selling_price ?? product.data.purchase_rate ?? 0)
      : (product.data.purchase_rate ?? product.data.cost_price ?? product.data.sales_rate ?? 0);
    setLines((current) => [
      ...current,
      {
        productSyncUuid: product.syncUuid,
        name: recordName('products', product.data),
        movementType:
          entryType === 'consumption' || entryType === 'transfer' ? 'out' : pickerMovement,
        quantity: '1',
        rate: String(rate),
        batchNumber: '',
        expiryDate: '',
        remarks: '',
      },
    ]);
    setErrors((current) => ({ ...current, items: undefined }));
    closeProductPicker();
  };
  const removeLine = (index: number) => {
    setLines((current) => current.filter((_, position) => position !== index));
    setErrors(emptyStockJournalErrors());
  };
  const onlinePayload = async (
    action: 'save' | 'save_and_post',
  ): Promise<StockJournalApiPayload> => {
    if (!scopeKey) throw new Error('Your company session is unavailable.');
    let syncedProducts: (LocalRecord | null)[] = [];
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await sync();
      syncedProducts = await Promise.all(
        lines.map((line) => getRecord(scopeKey, 'products', line.productSyncUuid)),
      );
      if (syncedProducts.every((product) => serverId(product))) break;
      if (useSyncStore.getState().error) break;
    }
    const productServerIds = Object.fromEntries(
      lines.flatMap((line, index) => {
        const id = serverId(syncedProducts[index]);
        return id ? [[line.productSyncUuid, id] as const] : [];
      }),
    );
    const [syncedFromLocation, syncedToLocation] = await Promise.all([
      fromLocation ? getRecord(scopeKey, 'stock_locations', fromLocation) : Promise.resolve(null),
      toLocation ? getRecord(scopeKey, 'stock_locations', toLocation) : Promise.resolve(null),
    ]);
    return buildStockJournalApiPayload(
      formValues,
      {
        productServerIds,
        fromLocationId: serverId(syncedFromLocation),
        toLocationId: serverId(syncedToLocation),
      },
      action,
    );
  };

  const save = async (intent: 'draft' | 'post') => {
    if (!scopeKey || !session || !canEdit) return;
    const nextErrors = validateStockJournalForm(formValues);
    setErrors(nextErrors);
    if (hasStockJournalErrors(nextErrors)) {
      const firstLineError = Object.values(nextErrors.lines)[0];
      Alert.alert(
        'Check this draft',
        nextErrors.date ??
          nextErrors.locations ??
          nextErrors.items ??
          nextErrors.productionTime ??
          firstLineError?.quantity ??
          firstLineError?.rate ??
          firstLineError?.expiryDate ??
          'Some details need your attention.',
      );
      return;
    }
    setSavingAction(intent);
    try {
      const syncedJournalId = record?.syncStatus === 'synced' ? serverId(record) : null;

      if (syncedJournalId) {
        const result = await updateStockJournal(
          session.tenant.slug,
          syncedJournalId,
          await onlinePayload(intent === 'post' ? 'save_and_post' : 'save'),
        );
        void sync();
        Alert.alert(intent === 'post' ? 'Stock journal posted' : 'Draft updated', result.message, [
          { text: 'Done', onPress: () => router.back() },
        ]);
        return;
      }

      const savedSyncUuid = await saveOfflineCreateOnlyRecord({
        scopeKey,
        table: 'stock_journal_entries',
        data: buildStockJournalPayload(
          formValues,
          String(
            record?.data.client_journal_number ?? `STK-${Date.now().toString(36).toUpperCase()}`,
          ),
        ),
        syncUuid: record?.syncUuid,
      });

      if (intent === 'draft') {
        router.back();
        void sync();
        return;
      }

      let syncedDraft: LocalRecord | null = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        await sync();
        syncedDraft = await getRecord(scopeKey, 'stock_journal_entries', savedSyncUuid);
        if (serverId(syncedDraft) && syncedDraft?.syncStatus === 'synced') break;
        if (useSyncStore.getState().error) break;
      }
      const syncedDraftId = serverId(syncedDraft);
      if (!syncedDraftId || syncedDraft?.syncStatus !== 'synced') {
        const syncMessage = useSyncStore.getState().error;
        throw new Error(
          syncMessage
            ? `The draft was saved, but could not be posted: ${syncMessage}`
            : 'The draft was saved on this device, but it must finish syncing before it can be posted.',
        );
      }
      const result = await postStockJournal(session.tenant.slug, syncedDraftId);
      void sync();
      Alert.alert('Stock journal posted', result.message, [
        { text: 'Done', onPress: () => router.back() },
      ]);
    } catch (error) {
      Alert.alert(
        intent === 'post' ? 'Could not post stock journal' : 'Could not save stock draft',
        getApiErrorMessage(error),
      );
    } finally {
      setSavingAction(null);
    }
  };

  const confirmPost = () => {
    Alert.alert(
      'Save and post this journal?',
      'Posting updates stock immediately and the journal will become read-only.',
      [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Save & post', onPress: () => void save('post') },
      ],
    );
  };

  return (
    <Screen>
      <AppHeader
        back
        title={posted ? 'Stock journal' : record ? 'Stock draft' : 'New stock journal'}
        subtitle={
          posted
            ? 'Posted stock movement'
            : record
              ? 'Edit, save or post this movement'
              : 'Save offline or post immediately'
        }
        action={record ? <SyncStatusBadge status={record.syncStatus} /> : undefined}
      />

      {!canEdit ? (
        <View style={styles.notice}>
          <View style={styles.noticeIcon}>
            <Check size={17} color={colors.warningInk} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.noticeTitle}>
              {posted
                ? 'Stock journal posted'
                : cancelled
                  ? 'Stock journal cancelled'
                  : 'Mobile entry unavailable'}
            </Text>
            <Text style={styles.noticeText}>
              {posted || cancelled
                ? 'This journal has completed its draft workflow and is read-only.'
                : 'Stock journal creation is not enabled for this account.'}
            </Text>
          </View>
        </View>
      ) : null}

      <View style={styles.workflowHero}>
        <View style={styles.workflowHeroTop}>
          <View style={styles.workflowHeroIcon}>{entryIcon(entryType, colors.white, 23)}</View>
          <View style={styles.flex}>
            <Text style={styles.workflowEyebrow}>CURRENT WORKFLOW</Text>
            <Text style={styles.workflowHeroTitle}>{stockJournalTypeLabel(entryType)}</Text>
          </View>
          <View style={styles.draftPill}>
            <Text style={styles.draftPillText}>
              {posted ? 'Posted' : cancelled ? 'Cancelled' : 'Draft'}
            </Text>
          </View>
        </View>
        <Text style={styles.workflowHeroText}>{entryDescriptions[entryType]}</Text>
        <Text style={styles.workflowHeroHint}>
          {posted
            ? 'This journal has updated stock.'
            : 'Save as a draft or post now to update stock.'}
        </Text>
      </View>

      <View style={styles.sectionHeader}>
        <View>
          <Text style={styles.sectionTitle}>What are you recording?</Text>
          <Text style={styles.sectionSubtitle}>Choose the workflow that matches the movement</Text>
        </View>
      </View>
      <View style={styles.workflowGrid}>
        {entryTypes.map((type) => {
          const selected = type === entryType;
          const label =
            type === 'consumption'
              ? 'Consumption'
              : type === 'production'
                ? 'Production'
                : type === 'transfer'
                  ? 'Transfer'
                  : 'Adjustment';
          return (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: !canEdit }}
              disabled={!canEdit}
              key={type}
              onPress={() => selectEntryType(type)}
              style={({ pressed }) => [
                styles.workflowOption,
                selected && styles.workflowOptionSelected,
                pressed && styles.pressed,
                !canEdit && styles.disabled,
              ]}
            >
              <View
                style={[styles.workflowOptionIcon, selected && styles.workflowOptionIconActive]}
              >
                {entryIcon(type, selected ? colors.white : colors.primary, 18)}
              </View>
              <Text style={[styles.workflowOptionTitle, selected && styles.primaryText]}>
                {label}
              </Text>
              <Text numberOfLines={2} style={styles.workflowOptionText}>
                {entryDescriptions[type]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeading}>
          <View style={styles.cardIcon}>
            <SlidersHorizontal size={18} color={colors.primary} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.cardTitle}>Entry details</Text>
            <Text style={styles.cardSubtitle}>Date, reference and reason</Text>
          </View>
        </View>
        <DateField
          variant="form"
          label="Journal date"
          title="Choose journal date"
          value={date}
          onChange={(value) => {
            setDate(value);
            setErrors((current) => ({ ...current, date: undefined }));
          }}
          error={errors.date}
          clearable={false}
          disabled={!canEdit}
        />
        <FormField
          editable={canEdit}
          label="Reference (optional)"
          onChangeText={setReference}
          placeholder="e.g. count sheet or work order"
          value={reference}
        />
        <FormField
          editable={canEdit}
          label="Narration"
          multiline
          numberOfLines={2}
          onChangeText={setNarration}
          placeholder="Why is this stock movement being recorded?"
          style={styles.compactMultiline}
          value={narration}
        />
      </View>

      {entryType === 'transfer' || entryType === 'production' ? (
        <View style={styles.card}>
          <View style={styles.cardHeading}>
            <View style={styles.cardIcon}>
              <MapPin size={18} color={colors.primary} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>
                {entryType === 'transfer' ? 'Transfer route' : 'Production locations'}
              </Text>
              <Text style={styles.cardSubtitle}>
                {entryType === 'transfer' ? 'Where stock leaves and arrives' : 'Optional on mobile'}
              </Text>
            </View>
          </View>
          <SelectionField
            disabled={!canEdit}
            helper={
              entryType === 'production' ? 'Where raw materials are consumed' : 'Stock leaves here'
            }
            label="Source location"
            onChange={(value) => {
              setFromLocation(value);
              setErrors((current) => ({ ...current, locations: undefined }));
            }}
            options={locationOptions}
            placeholder="Choose source"
            value={fromLocation}
          />
          <View style={styles.routeConnector}>
            <View style={styles.routeLine} />
            <View style={styles.routeArrow}>
              <ArrowRight size={16} color={colors.primary} />
            </View>
            <View style={styles.routeLine} />
          </View>
          <SelectionField
            disabled={!canEdit}
            helper={
              entryType === 'production'
                ? 'Where finished products are received'
                : 'Stock arrives here'
            }
            label="Destination location"
            onChange={(value) => {
              setToLocation(value);
              setErrors((current) => ({ ...current, locations: undefined }));
            }}
            options={locationOptions}
            placeholder="Choose destination"
            value={toLocation}
          />
          {errors.locations ? <Text style={styles.errorText}>{errors.locations}</Text> : null}
        </View>
      ) : null}

      {entryType === 'production' ? (
        <View style={styles.card}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: productionExpanded }}
            onPress={() => setProductionExpanded((current) => !current)}
            style={({ pressed }) => [styles.collapsibleHeader, pressed && styles.pressed]}
          >
            <View style={styles.cardIcon}>
              <Factory size={18} color={colors.primary} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>Production details</Text>
              <Text numberOfLines={1} style={styles.cardSubtitle}>
                {productionSummary || 'Batch, work order, shift and timing'}
              </Text>
            </View>
            {productionExpanded ? (
              <ChevronUp size={20} color={colors.inkMuted} />
            ) : (
              <ChevronDown size={20} color={colors.inkMuted} />
            )}
          </Pressable>
          {productionExpanded ? (
            <View style={styles.collapsibleBody}>
              <FormField
                editable={canEdit}
                label="Production batch"
                onChangeText={setProductionBatchNumber}
                placeholder="Batch or lot number"
                value={productionBatchNumber}
              />
              <FormField
                editable={canEdit}
                label="Work order"
                onChangeText={setWorkOrderNumber}
                placeholder="e.g. WO-0001"
                value={workOrderNumber}
              />
              <Text style={styles.fieldLabel}>Shift</Text>
              <View style={styles.chipRow}>
                {productionShifts.map((shift) => (
                  <Pressable
                    disabled={!canEdit}
                    key={shift}
                    onPress={() => setProductionShift(productionShift === shift ? '' : shift)}
                    style={[
                      styles.choiceChip,
                      productionShift === shift && styles.choiceChipSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.choiceChipText,
                        productionShift === shift && styles.primaryText,
                      ]}
                    >
                      {shift}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <FormField
                editable={canEdit}
                label="Machine or line"
                onChangeText={setMachineName}
                placeholder="e.g. Mixer A or Line 1"
                value={machineName}
              />
              <View style={styles.fieldPair}>
                <View style={styles.fieldHalf}>
                  <FormField
                    editable={canEdit}
                    error={errors.productionTime}
                    label="Start time"
                    onChangeText={(value) => {
                      setProductionStartTime(value);
                      setErrors((current) => ({ ...current, productionTime: undefined }));
                    }}
                    placeholder="08:30"
                    value={productionStartTime}
                  />
                </View>
                <View style={styles.fieldHalf}>
                  <FormField
                    editable={canEdit}
                    label="End time"
                    onChangeText={(value) => {
                      setProductionEndTime(value);
                      setErrors((current) => ({ ...current, productionTime: undefined }));
                    }}
                    placeholder="17:00"
                    value={productionEndTime}
                  />
                </View>
              </View>
              <FormField
                editable={canEdit}
                label="Production notes"
                multiline
                numberOfLines={2}
                onChangeText={setProductionNotes}
                placeholder="Quality observations, downtime or process notes"
                style={styles.compactMultiline}
                value={productionNotes}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.sectionHeader}>
        <View style={styles.flex}>
          <Text style={styles.sectionTitle}>Products</Text>
          <Text style={styles.sectionSubtitle}>
            {lines.length
              ? `${lines.length} item${lines.length === 1 ? '' : 's'} · ${totalQuantity.toLocaleString()} total qty`
              : 'Add the products involved in this movement'}
          </Text>
        </View>
        {canEdit && entryType !== 'production' ? (
          <Pressable
            accessibilityLabel="Add product"
            accessibilityRole="button"
            onPress={() => openProductPicker()}
            style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
          >
            <Plus size={17} color={colors.white} />
            <Text style={styles.addButtonText}>Add</Text>
          </Pressable>
        ) : null}
      </View>

      {canEdit && entryType === 'production' ? (
        <View style={styles.productionAddRow}>
          <Pressable
            onPress={() => openProductPicker('out')}
            style={({ pressed }) => [styles.productionAddButton, pressed && styles.pressed]}
          >
            <View style={[styles.movementIcon, styles.outMovementIcon]}>
              <ArrowUpFromLine size={17} color={colors.danger} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.productionAddTitle}>Add material</Text>
              <Text style={styles.productionAddText}>Consumed · OUT</Text>
            </View>
            <Plus size={18} color={colors.inkMuted} />
          </Pressable>
          <Pressable
            onPress={() => openProductPicker('in')}
            style={({ pressed }) => [styles.productionAddButton, pressed && styles.pressed]}
          >
            <View style={[styles.movementIcon, styles.inMovementIcon]}>
              <ArrowDownToLine size={17} color={colors.secondary} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.productionAddTitle}>Add output</Text>
              <Text style={styles.productionAddText}>Finished · IN</Text>
            </View>
            <Plus size={18} color={colors.inkMuted} />
          </Pressable>
        </View>
      ) : null}

      {errors.items ? <Text style={styles.errorBanner}>{errors.items}</Text> : null}
      {!lines.length ? (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <Package size={28} color={colors.primary} />
          </View>
          <Text style={styles.emptyTitle}>No products added yet</Text>
          <Text style={styles.emptyText}>
            {entryType === 'production'
              ? 'Add the raw materials used and the finished products received.'
              : 'Search your offline product list and add the stock to record.'}
          </Text>
          {canEdit ? (
            <Button
              label={entryType === 'production' ? 'Add raw material' : 'Choose a product'}
              onPress={() => openProductPicker(entryType === 'production' ? 'out' : undefined)}
              style={styles.emptyButton}
              variant="secondary"
            />
          ) : null}
        </View>
      ) : null}

      {lines.map((line, index) => {
        const product = products.find((candidate) => candidate.syncUuid === line.productSyncUuid);
        const productName = recordName('products', product?.data ?? { name: line.name });
        const sku = String(product?.data.sku ?? '').trim();
        const stock = Number(
          product?.data.current_stock ??
            product?.data.stock_quantity ??
            product?.data.quantity ??
            0,
        );
        const expanded = expandedLines.includes(line.productSyncUuid);
        const lineErrors = errors.lines[index] ?? {};
        const lineValue = numberFromText(line.quantity) * numberFromText(line.rate);
        const canChooseMovement = entryType === 'adjustment' || entryType === 'production';
        return (
          <View key={line.productSyncUuid} style={styles.lineCard}>
            <View style={styles.lineHeader}>
              <View
                style={[
                  styles.lineMovementIcon,
                  line.movementType === 'in' ? styles.inMovementIcon : styles.outMovementIcon,
                ]}
              >
                {line.movementType === 'in' ? (
                  <ArrowDownToLine size={18} color={colors.secondary} />
                ) : (
                  <ArrowUpFromLine size={18} color={colors.danger} />
                )}
              </View>
              <View style={styles.flex}>
                <Text numberOfLines={1} style={styles.lineTitle}>
                  {productName}
                </Text>
                <Text numberOfLines={1} style={styles.lineMeta}>
                  {[sku ? `SKU ${sku}` : null, `Available ${stock.toLocaleString()}`]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              {canEdit ? (
                <Pressable
                  accessibilityLabel={`Remove ${productName}`}
                  onPress={() => removeLine(index)}
                  style={styles.deleteButton}
                >
                  <Trash2 size={17} color={colors.danger} />
                </Pressable>
              ) : null}
            </View>

            {canChooseMovement ? (
              <View style={styles.movementSelector}>
                <Pressable
                  disabled={!canEdit}
                  onPress={() => updateLine(index, { movementType: 'in' })}
                  style={[
                    styles.movementChoice,
                    line.movementType === 'in' && styles.movementChoiceIn,
                  ]}
                >
                  <Text
                    style={[styles.movementChoiceText, line.movementType === 'in' && styles.inText]}
                  >
                    {entryType === 'production' ? 'Finished product · IN' : 'Stock in'}
                  </Text>
                </Pressable>
                <Pressable
                  disabled={!canEdit}
                  onPress={() => updateLine(index, { movementType: 'out' })}
                  style={[
                    styles.movementChoice,
                    line.movementType === 'out' && styles.movementChoiceOut,
                  ]}
                >
                  <Text
                    style={[
                      styles.movementChoiceText,
                      line.movementType === 'out' && styles.outText,
                    ]}
                  >
                    {entryType === 'production' ? 'Raw material · OUT' : 'Stock out'}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.fixedMovement}>
                <ArrowUpFromLine size={15} color={colors.danger} />
                <Text style={styles.fixedMovementText}>
                  {entryType === 'transfer' ? 'Moves out of source location' : 'Stock out'}
                </Text>
              </View>
            )}

            <View style={styles.fieldPair}>
              <View style={styles.fieldHalf}>
                <AmountField
                  editable={canEdit}
                  error={lineErrors.quantity}
                  label="Quantity"
                  onChangeText={(quantity) => updateLine(index, { quantity })}
                  value={line.quantity}
                />
              </View>
              <View style={styles.fieldHalf}>
                <AmountField
                  editable={canEdit}
                  error={lineErrors.rate}
                  label="Rate"
                  onChangeText={(rate) => updateLine(index, { rate })}
                  value={line.rate}
                />
              </View>
            </View>
            <View style={styles.lineFooter}>
              <View>
                <Text style={styles.lineValueLabel}>ITEM VALUE</Text>
                <Text style={styles.lineValue}>{lineValue.toLocaleString('en-NG')}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                onPress={() =>
                  setExpandedLines((current) =>
                    expanded
                      ? current.filter((id) => id !== line.productSyncUuid)
                      : [...current, line.productSyncUuid],
                  )
                }
                style={({ pressed }) => [styles.moreButton, pressed && styles.pressed]}
              >
                <Text style={styles.moreButtonText}>{expanded ? 'Less' : 'Lot & notes'}</Text>
                {expanded ? (
                  <ChevronUp size={16} color={colors.primary} />
                ) : (
                  <ChevronDown size={16} color={colors.primary} />
                )}
              </Pressable>
            </View>
            {expanded ? (
              <View style={styles.lineDetails}>
                <FormField
                  editable={canEdit}
                  label="Batch or lot number"
                  onChangeText={(batchNumber) => updateLine(index, { batchNumber })}
                  placeholder="Optional"
                  value={line.batchNumber}
                />
                <DateField
                  variant="form"
                  label="Expiry date"
                  title="Choose expiry date"
                  value={line.expiryDate}
                  onChange={(expiryDate) => updateLine(index, { expiryDate })}
                  placeholder="Optional"
                  error={lineErrors.expiryDate}
                  disabled={!canEdit}
                />
                <FormField
                  editable={canEdit}
                  label="Item notes"
                  multiline
                  numberOfLines={2}
                  onChangeText={(remarks) => updateLine(index, { remarks })}
                  placeholder="Lot, quality or handling notes"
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
          <View>
            <Text style={styles.summaryLabel}>TOTAL QUANTITY</Text>
            <Text style={styles.summaryValue}>{totalQuantity.toLocaleString()}</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryRight}>
            <Text style={styles.summaryLabel}>ESTIMATED VALUE</Text>
            <Text style={styles.summaryValue}>{totalValue.toLocaleString('en-NG')}</Text>
          </View>
        </View>
      ) : null}
      {canEdit ? (
        <View style={styles.saveArea}>
          <View style={styles.saveActions}>
            <Button
              disabled={savingAction !== null}
              label="Save draft"
              loading={savingAction === 'draft'}
              onPress={() => void save('draft')}
              style={styles.saveHalf}
              variant="secondary"
            />
            <Button
              disabled={savingAction !== null}
              label="Save & post"
              loading={savingAction === 'post'}
              onPress={confirmPost}
              style={styles.saveHalf}
            />
          </View>
          <Text style={styles.saveHint}>Drafts work offline · posting requires a connection</Text>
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
                <Text style={styles.selectorTitle}>Add a product</Text>
                <Text style={styles.selectorSubtitle}>
                  Search {products.length} products saved on this device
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
            {entryType === 'adjustment' || entryType === 'production' ? (
              <View style={styles.pickerMovementRow}>
                <Pressable
                  onPress={() => setPickerMovement('out')}
                  style={[
                    styles.pickerMovement,
                    pickerMovement === 'out' && styles.pickerMovementOut,
                  ]}
                >
                  <ArrowUpFromLine
                    size={17}
                    color={pickerMovement === 'out' ? colors.danger : colors.inkMuted}
                  />
                  <Text
                    style={[styles.pickerMovementText, pickerMovement === 'out' && styles.outText]}
                  >
                    {entryType === 'production' ? 'Raw material · OUT' : 'Stock out'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setPickerMovement('in')}
                  style={[
                    styles.pickerMovement,
                    pickerMovement === 'in' && styles.pickerMovementIn,
                  ]}
                >
                  <ArrowDownToLine
                    size={17}
                    color={pickerMovement === 'in' ? colors.secondary : colors.inkMuted}
                  />
                  <Text
                    style={[styles.pickerMovementText, pickerMovement === 'in' && styles.inText]}
                  >
                    {entryType === 'production' ? 'Finished product · IN' : 'Stock in'}
                  </Text>
                </Pressable>
              </View>
            ) : null}
            <View style={styles.searchBox}>
              <Search size={18} color={colors.inkMuted} />
              <TextInput
                autoCapitalize="none"
                autoFocus
                onChangeText={setProductSearch}
                placeholder="Search name, SKU or barcode"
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
                  <Search size={24} color={colors.inkMuted} />
                  <Text style={styles.emptyPicker}>No matching product found.</Text>
                </View>
              }
              renderItem={({ item: product }) => {
                const selected = lines.some((line) => line.productSyncUuid === product.syncUuid);
                const sku = String(product.data.sku ?? '').trim();
                const barcode = String(product.data.barcode ?? '').trim();
                const stock = Number(
                  product.data.current_stock ??
                    product.data.stock_quantity ??
                    product.data.quantity ??
                    0,
                );
                return (
                  <Pressable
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
                      <Text style={styles.productStock}>Available: {stock.toLocaleString()}</Text>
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
    flex: { flex: 1 },
    pressed: { opacity: 0.82 },
    disabled: { opacity: 0.58 },
    primaryText: { color: colors.primary },
    inText: { color: colors.secondary },
    outText: { color: colors.danger },
    placeholder: { color: colors.inkMuted, fontWeight: '500' },
    notice: {
      flexDirection: 'row',
      gap: 11,
      alignItems: 'flex-start',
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
    noticeTitle: { color: colors.warningInk, fontSize: 13, fontWeight: '800' },
    noticeText: { color: colors.warningInk, fontSize: 12, lineHeight: 18, marginTop: 3 },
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
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1.1,
    },
    workflowHeroTitle: { color: colors.white, fontSize: 20, fontWeight: '900', marginTop: 2 },
    workflowHeroText: { color: colors.white, fontSize: 13, lineHeight: 20, marginTop: 14 },
    workflowHeroHint: {
      color: 'rgba(255,255,255,0.72)',
      fontSize: 11,
      lineHeight: 17,
      marginTop: 5,
    },
    draftPill: {
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    draftPillText: { color: colors.white, fontSize: 11, fontWeight: '800' },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      marginTop: 25,
      marginBottom: 11,
    },
    sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '900' },
    sectionSubtitle: { color: colors.inkMuted, fontSize: 12, lineHeight: 17, marginTop: 3 },
    workflowGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    workflowOption: {
      width: '48.4%',
      minHeight: 132,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    workflowOptionSelected: {
      borderWidth: 1.5,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    workflowOptionIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.primarySoft,
    },
    workflowOptionIconActive: { backgroundColor: colors.primary },
    workflowOptionTitle: { color: colors.ink, fontSize: 14, fontWeight: '800', marginTop: 10 },
    workflowOptionText: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 4 },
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
    fieldLabel: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 7 },
    fieldHelper: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 5 },
    selectionGroup: { marginBottom: 16 },
    selectionField: {
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    selectionValue: { color: colors.ink, fontSize: 15, fontWeight: '700' },
    selectionDetail: { color: colors.inkMuted, fontSize: 11, marginTop: 3 },
    routeConnector: { flexDirection: 'row', alignItems: 'center', marginTop: -7, marginBottom: 9 },
    routeLine: { height: 1, flex: 1, backgroundColor: colors.border },
    routeArrow: {
      width: 30,
      height: 30,
      alignItems: 'center',
      justifyContent: 'center',
      marginHorizontal: 9,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    errorText: { color: colors.danger, fontSize: 12, marginTop: -7, marginBottom: 16 },
    collapsibleHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      paddingBottom: 14,
    },
    collapsibleBody: { paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.border },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
    choiceChip: {
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
    },
    choiceChipSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    choiceChipText: { color: colors.inkMuted, fontSize: 12, fontWeight: '700' },
    fieldPair: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    fieldHalf: { flex: 1 },
    addButton: {
      minHeight: 40,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
    addButtonText: { color: colors.white, fontSize: 12, fontWeight: '800' },
    productionAddRow: { flexDirection: 'row', gap: 10, marginBottom: 11 },
    productionAddButton: {
      minHeight: 74,
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 11,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    productionAddTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' },
    productionAddText: { color: colors.inkMuted, fontSize: 10, marginTop: 3 },
    movementIcon: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
    },
    inMovementIcon: { backgroundColor: colors.secondarySoft },
    outMovementIcon: { backgroundColor: colors.dangerSoft },
    errorBanner: {
      color: colors.danger,
      fontSize: 12,
      lineHeight: 18,
      marginBottom: 10,
      padding: 11,
      borderRadius: radius.sm,
      backgroundColor: colors.dangerSoft,
    },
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
      maxWidth: 280,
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
      paddingBottom: 0,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    lineHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 13 },
    lineMovementIcon: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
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
    movementSelector: {
      flexDirection: 'row',
      gap: 5,
      marginBottom: 15,
      padding: 4,
      borderRadius: 12,
      backgroundColor: colors.canvas,
    },
    movementChoice: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 9 },
    movementChoiceIn: { backgroundColor: colors.secondarySoft },
    movementChoiceOut: { backgroundColor: colors.dangerSoft },
    movementChoiceText: { color: colors.inkMuted, fontSize: 10, fontWeight: '800' },
    fixedMovement: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      alignSelf: 'flex-start',
      marginBottom: 15,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: radius.pill,
      backgroundColor: colors.dangerSoft,
    },
    fixedMovementText: { color: colors.danger, fontSize: 10, fontWeight: '800' },
    lineFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingBottom: 14,
    },
    lineValueLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
    lineValue: { color: colors.ink, fontSize: 15, fontWeight: '900', marginTop: 2 },
    moreButton: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 7 },
    moreButtonText: { color: colors.primary, fontSize: 11, fontWeight: '800' },
    lineDetails: { paddingTop: 15, borderTopWidth: 1, borderTopColor: colors.border },
    summaryCard: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 4,
      padding: 16,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
    },
    summaryLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
    summaryValue: { color: colors.primary, fontSize: 17, fontWeight: '900', marginTop: 3 },
    summaryDivider: { width: 1, height: 38, marginHorizontal: 18, backgroundColor: colors.border },
    summaryRight: { flex: 1, alignItems: 'flex-end' },
    saveArea: { marginTop: 22 },
    saveActions: { flexDirection: 'row', gap: 10 },
    saveHalf: { flex: 1, paddingHorizontal: 10 },
    saveHint: { color: colors.inkMuted, fontSize: 11, textAlign: 'center', marginTop: 9 },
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
      minHeight: 62,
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
    pickerMovementRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
    pickerMovement: {
      minHeight: 45,
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 8,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
    },
    pickerMovementOut: { borderColor: colors.danger, backgroundColor: colors.dangerSoft },
    pickerMovementIn: { borderColor: colors.secondary, backgroundColor: colors.secondarySoft },
    pickerMovementText: { color: colors.inkMuted, fontSize: 10, fontWeight: '800' },
    productRow: {
      minHeight: 82,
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
    productStock: { color: colors.secondary, fontSize: 10, fontWeight: '700', marginTop: 4 },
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
