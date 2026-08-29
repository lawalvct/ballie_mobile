import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import {
  AlertCircle,
  Barcode,
  Box,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Coins,
  Globe2,
  Images,
  Package,
  Percent,
  RefreshCw,
  Ruler,
  Search,
  Settings2,
  ShoppingBag,
  Tag,
  Trash2,
  Wrench,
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
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AmountField } from '@/components/ui/AmountField';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { Screen } from '@/components/ui/Screen';
import {
  getRecord,
  listAllRecords,
  saveOfflineCreateOnlyRecord,
  saveOfflineRecord,
  type LocalRecord,
} from '@/database/repository';
import {
  enqueueProductMedia,
  listProductMediaOutbox,
  removeProductMediaOutboxItem,
  type ProductMediaOutboxItem,
} from '@/database/product-media-outbox';
import { sessionScopeKey } from '@/database/scope';
import {
  buildProductPayload,
  generatedProductSku,
  productFormValuesFromRecord,
  validateProductForm,
  type ProductFormErrors,
  type ProductFormValues,
  type ProductType,
} from '@/features/inventory/product-form';
import {
  chooseProductPhotos,
  discardProductMediaDraft,
  MAX_PRODUCT_GALLERY_IMAGES,
  takeProductPhoto,
  type ProductMediaDraft,
} from '@/features/inventory/product-media-picker';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type LoadState = 'ready' | 'loading' | 'not-found' | 'error';
type ReferenceOption = { id: string; label: string; detail?: string };

type DisplayMedia = {
  key: string;
  uri: string;
  kind: 'draft' | 'queued' | 'remote';
  draft?: ProductMediaDraft;
  queued?: ProductMediaOutboxItem;
};

function routeValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function referenceId(record: LocalRecord): string | null {
  const value = record.serverId ?? record.data.id;
  if (value == null || String(value).trim() === '') return null;
  return String(value);
}

function referenceOptions(records: LocalRecord[], kind: 'category' | 'unit'): ReferenceOption[] {
  const options: ReferenceOption[] = [];
  records.forEach((record) => {
    const id = referenceId(record);
    if (!id) return;
    const name = String(record.data.name ?? '').trim() || `Unnamed ${kind}`;
    const symbol = kind === 'unit' ? String(record.data.symbol ?? '').trim() : '';
    const detail = symbol || (record.data.is_active === false ? 'Inactive' : '');
    options.push({ id, label: name, ...(detail ? { detail } : {}) });
  });
  return options.sort((left, right) => left.label.localeCompare(right.label));
}

function firstImageUrl(data: Record<string, unknown>): string | null {
  for (const value of [data.image_url, data.image]) {
    if (typeof value === 'string' && /^https?:\/\//i.test(value.trim())) return value.trim();
  }
  return null;
}

function galleryImageUrls(data: Record<string, unknown>): string[] {
  const values = [data.gallery_images, data.images].find(Array.isArray);
  if (!Array.isArray(values)) return [];
  return values.flatMap((entry) => {
    if (typeof entry === 'string' && /^https?:\/\//i.test(entry.trim())) return [entry.trim()];
    if (!entry || typeof entry !== 'object') return [];
    const item = entry as Record<string, unknown>;
    const url = [item.image_url, item.url, item.image].find(
      (value): value is string => typeof value === 'string' && /^https?:\/\//i.test(value.trim()),
    );
    return url ? [url.trim()] : [];
  });
}

type ChoiceFieldProps = {
  label: string;
  value: string;
  options: ReferenceOption[];
  placeholder: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  helper?: string;
};

function ChoiceField({
  label,
  value,
  options,
  placeholder,
  onChange,
  disabled,
  helper,
}: ChoiceFieldProps) {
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
    <View style={styles.choiceGroup}>
      <Text style={styles.inputLabel}>{label}</Text>
      <Pressable
        accessibilityLabel={`${label}: ${selected?.label ?? placeholder}`}
        accessibilityRole="button"
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.choiceField,
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}
      >
        <View style={styles.flex}>
          <Text numberOfLines={1} style={[styles.choiceValue, !selected && styles.placeholder]}>
            {selected?.label ?? placeholder}
          </Text>
          {selected?.detail ? <Text style={styles.choiceDetail}>{selected.detail}</Text> : null}
        </View>
        <ChevronDown size={18} color={colors.inkMuted} />
      </Pressable>
      {helper ? <Text style={styles.fieldHelper}>{helper}</Text> : null}

      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable accessibilityLabel={`Close ${label}`} onPress={close} style={styles.backdrop}>
          <Pressable onPress={() => {}} style={styles.selectorSheet}>
            <View style={styles.selectorHeader}>
              <View style={styles.flex}>
                <Text accessibilityRole="header" style={styles.selectorTitle}>
                  Choose {label.toLocaleLowerCase()}
                </Text>
                <Text style={styles.selectorSubtitle}>
                  {options.length} available on this device
                </Text>
              </View>
              <Pressable accessibilityLabel="Close" onPress={close} style={styles.closeButton}>
                <X size={19} color={colors.ink} />
              </Pressable>
            </View>
            <View style={styles.selectorSearch}>
              <Search size={17} color={colors.inkMuted} />
              <TextInput
                autoCapitalize="none"
                autoFocus
                onChangeText={setSearch}
                placeholder={`Search ${label.toLocaleLowerCase()}`}
                placeholderTextColor={colors.inkMuted}
                style={styles.selectorSearchInput}
                value={search}
              />
            </View>
            <FlatList
              data={filtered}
              keyExtractor={(option) => option.id}
              keyboardShouldPersistTaps="handled"
              style={styles.selectorList}
              renderItem={({ item }) => {
                const active = item.id === value;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      onChange(item.id);
                      close();
                    }}
                    style={({ pressed }) => [
                      styles.selectorOption,
                      active && styles.selectorOptionActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.flex}>
                      <Text style={[styles.selectorOptionText, active && styles.selectedText]}>
                        {item.label}
                      </Text>
                      {item.detail ? <Text style={styles.choiceDetail}>{item.detail}</Text> : null}
                    </View>
                    {active ? <Check size={18} color={colors.primary} /> : null}
                  </Pressable>
                );
              }}
              ListHeaderComponent={
                value ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      onChange('');
                      close();
                    }}
                    style={({ pressed }) => [styles.selectorOption, pressed && styles.pressed]}
                  >
                    <Text style={styles.clearChoice}>No {label.toLocaleLowerCase()}</Text>
                  </Pressable>
                ) : null
              }
              ListEmptyComponent={
                <View style={styles.selectorEmpty}>
                  <Text style={styles.selectorEmptyTitle}>Nothing found</Text>
                  <Text style={styles.selectorSubtitle}>
                    Sync or create this reference from Inventory first.
                  </Text>
                </View>
              }
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

type SwitchRowProps = {
  label: string;
  description: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
};

function SwitchRow({ label, description, value, onChange, disabled }: SwitchRowProps) {
  const { colors, styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.switchRow}>
      <View style={styles.flex}>
        <Text style={styles.switchLabel}>{label}</Text>
        <Text style={styles.switchDescription}>{description}</Text>
      </View>
      <Switch
        accessibilityLabel={label}
        disabled={disabled}
        onValueChange={onChange}
        thumbColor={colors.white}
        trackColor={{ false: colors.border, true: colors.primary }}
        value={value}
      />
    </View>
  );
}

export function ProductFormScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ syncUuid?: string | string[] }>();
  const recordId = routeValue(params.syncUuid);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const canWrite = bootstrap?.sync.pushable_tables.includes('products') === true;
  const [record, setRecord] = useState<LocalRecord | null>(null);
  const [savedProductSyncUuid, setSavedProductSyncUuid] = useState<string | null>(null);
  const [values, setValues] = useState<ProductFormValues>(() => productFormValuesFromRecord());
  const [errors, setErrors] = useState<ProductFormErrors>({});
  const [categories, setCategories] = useState<LocalRecord[]>([]);
  const [units, setUnits] = useState<LocalRecord[]>([]);
  const [loadState, setLoadState] = useState<LoadState>(recordId ? 'loading' : 'ready');
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [advancedExpanded, setAdvancedExpanded] = useState(false);
  const [commerceExpanded, setCommerceExpanded] = useState(false);
  const [primaryDraft, setPrimaryDraft] = useState<ProductMediaDraft | null>(null);
  const [galleryDrafts, setGalleryDrafts] = useState<ProductMediaDraft[]>([]);
  const [queuedMedia, setQueuedMedia] = useState<ProductMediaOutboxItem[]>([]);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      if (!scopeKey) {
        if (recordId) {
          setLoadError('Your company session is not available on this device.');
          setLoadState('error');
        }
        return;
      }

      try {
        const [savedCategories, savedUnits, savedProduct, savedMedia] = await Promise.all([
          listAllRecords(scopeKey, 'product_categories'),
          listAllRecords(scopeKey, 'units'),
          recordId ? getRecord(scopeKey, 'products', recordId) : Promise.resolve(null),
          recordId ? listProductMediaOutbox(scopeKey, recordId) : Promise.resolve([]),
        ]);
        if (!active) return;
        setCategories(savedCategories);
        setUnits(savedUnits);
        setQueuedMedia(savedMedia);
        if (recordId && !savedProduct) {
          setLoadState('not-found');
          return;
        }
        if (savedProduct) {
          setRecord(savedProduct);
          const loaded = productFormValuesFromRecord(savedProduct.data);
          setValues(loaded);
          setAdvancedExpanded(Boolean(loaded.barcode || loaded.hsnCode));
          setCommerceExpanded(
            Boolean(
              (loaded.taxRate && Number(loaded.taxRate.replaceAll(',', '')) !== 0) ||
                loaded.taxInclusive ||
                loaded.slug ||
                loaded.shortDescription ||
                loaded.longDescription ||
                loaded.isVisibleOnline ||
                loaded.isFeatured,
            ),
          );
        }
        setErrors({});
        setLoadError('');
        setLoadState('ready');
      } catch (error) {
        if (!active) return;
        setLoadError(
          error instanceof Error ? error.message : 'The saved product could not be read.',
        );
        setLoadState('error');
      }
    })();
    return () => {
      active = false;
    };
  }, [loadAttempt, recordId, scopeKey]);

  const categoryOptions = useMemo(() => referenceOptions(categories, 'category'), [categories]);
  const unitOptions = useMemo(() => referenceOptions(units, 'unit'), [units]);
  const unsyncedCategories = categories.length - categoryOptions.length;
  const unsyncedUnits = units.length - unitOptions.length;
  const title = recordId ? `${canWrite ? 'Edit' : 'View'} product` : 'New product';
  const productName = values.name.trim() || 'Untitled product';
  const queuedPrimary = queuedMedia.find((item) => item.role === 'primary') ?? null;
  const remotePrimary = record ? firstImageUrl(record.data) : null;
  const primaryImage = primaryDraft?.uri ?? queuedPrimary?.localUri ?? remotePrimary;
  const galleryImages = useMemo<DisplayMedia[]>(
    () => {
      const queuedGallery = queuedMedia.filter((item) => item.role === 'gallery');
      const remoteGallery = record ? galleryImageUrls(record.data) : [];
      return [
        ...galleryDrafts.map((draft) => ({
          key: draft.clientMediaUuid,
          uri: draft.uri,
          kind: 'draft' as const,
          draft,
        })),
        ...queuedGallery.map((queued) => ({
          key: queued.clientMediaUuid,
          uri: queued.localUri,
          kind: 'queued' as const,
          queued,
        })),
        ...remoteGallery.map((uri, index) => ({
          key: `remote-${index}-${uri}`,
          uri,
          kind: 'remote' as const,
        })),
      ].slice(0, MAX_PRODUCT_GALLERY_IMAGES);
    },
    [galleryDrafts, queuedMedia, record],
  );

  const update = <Key extends keyof ProductFormValues>(key: Key, value: ProductFormValues[Key]) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
  };

  const chooseType = (type: ProductType) => {
    update('type', type);
  };

  const runMediaAction = async (action: () => Promise<void>) => {
    if (!canWrite || mediaBusy) return;
    setMediaBusy(true);
    try {
      await action();
    } catch (error) {
      Alert.alert(
        'Could not add photo',
        error instanceof Error ? error.message : 'The selected photo could not be prepared.',
      );
    } finally {
      setMediaBusy(false);
    }
  };

  const replacePrimaryDraft = async (draft: ProductMediaDraft | null) => {
    if (!draft) return;
    if (primaryDraft) await discardProductMediaDraft(primaryDraft);
    setPrimaryDraft(draft);
  };

  const addGalleryDrafts = (drafts: ProductMediaDraft[]) => {
    const available = Math.max(0, MAX_PRODUCT_GALLERY_IMAGES - galleryImages.length);
    const accepted = drafts.slice(0, available);
    const discarded = drafts.slice(available);
    setGalleryDrafts((current) => [...current, ...accepted]);
    void Promise.all(discarded.map((draft) => discardProductMediaDraft(draft)));
  };

  const removeDisplayMedia = async (media: DisplayMedia) => {
    if (!scopeKey || !canWrite || media.kind === 'remote') return;
    if (media.draft) {
      setGalleryDrafts((current) =>
        current.filter((draft) => draft.clientMediaUuid !== media.draft?.clientMediaUuid),
      );
      await discardProductMediaDraft(media.draft);
      return;
    }
    if (media.queued) {
      await removeProductMediaOutboxItem(scopeKey, media.queued.clientMediaUuid);
      setQueuedMedia((current) =>
        current.filter((item) => item.clientMediaUuid !== media.queued?.clientMediaUuid),
      );
    }
  };

  const removePrimaryImage = async () => {
    if (!scopeKey || !canWrite) return;
    if (primaryDraft) {
      const draft = primaryDraft;
      setPrimaryDraft(null);
      await discardProductMediaDraft(draft);
      return;
    }
    if (queuedPrimary) {
      await removeProductMediaOutboxItem(scopeKey, queuedPrimary.clientMediaUuid);
      setQueuedMedia((current) =>
        current.filter((item) => item.clientMediaUuid !== queuedPrimary.clientMediaUuid),
      );
    }
  };

  const save = async () => {
    if (!scopeKey || !canWrite || loadState !== 'ready') return;
    const nextErrors = validateProductForm(values);
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      Alert.alert('Check product details', 'Complete the highlighted fields before saving.');
      return;
    }

    setSaving(true);
    let productSaved = false;
    try {
      const payload = buildProductPayload(values, record?.data.maintain_stock);
      const previouslySavedProduct = !record && savedProductSyncUuid
        ? await getRecord(scopeKey, 'products', savedProductSyncUuid)
        : null;
      const savedSyncUuid = record
        ? await saveOfflineRecord({
            scopeKey,
            table: 'products',
            data: payload,
            syncUuid: record.syncUuid,
            serverVersion: record.serverVersion,
            action: 'update',
          })
        : savedProductSyncUuid && previouslySavedProduct?.syncStatus === 'synced'
          ? await saveOfflineRecord({
              scopeKey,
              table: 'products',
              data: payload,
              syncUuid: savedProductSyncUuid,
              serverVersion: previouslySavedProduct.serverVersion,
              action: 'update',
            })
          : savedProductSyncUuid
          ? await saveOfflineCreateOnlyRecord({
              scopeKey,
              table: 'products',
              data: payload,
              syncUuid: savedProductSyncUuid,
            })
          : await saveOfflineRecord({
              scopeKey,
              table: 'products',
              data: payload,
              action: 'create',
            });
      setSavedProductSyncUuid(savedSyncUuid);
      productSaved = true;
      const drafts = [primaryDraft, ...galleryDrafts].filter(
        (draft): draft is ProductMediaDraft => draft !== null,
      );
      await enqueueProductMedia({ scopeKey, productSyncUuid: savedSyncUuid, drafts });
      await Promise.all(drafts.map((draft) => discardProductMediaDraft(draft)));
      router.back();
      void sync();
    } catch (error) {
      Alert.alert(
        productSaved ? 'Product saved without photos' : 'Could not save product',
        productSaved
          ? 'The product details are safe on this device, but its photos could not be queued. Please try saving the photos again.'
          : error instanceof Error
            ? error.message
            : 'Your changes were not stored. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const header = (
    <AppHeader
      back
      title={title}
      subtitle="Offline-ready inventory catalogue"
      action={record ? <SyncStatusBadge status={record.syncStatus} /> : undefined}
    />
  );

  if (recordId && loadState === 'loading') {
    return (
      <Screen contentContainerStyle={styles.content}>
        {header}
        <View style={styles.stateCard}>
          <ActivityIndicator size="large" color={colors.orange} />
          <Text style={styles.stateTitle}>Opening product</Text>
          <Text style={styles.stateText}>Reading the saved catalogue entry from this device.</Text>
        </View>
      </Screen>
    );
  }

  if (recordId && (loadState === 'not-found' || loadState === 'error')) {
    const missing = loadState === 'not-found';
    return (
      <Screen contentContainerStyle={styles.content}>
        {header}
        <View accessibilityRole="alert" style={styles.stateCard}>
          <View style={[styles.stateIcon, !missing && styles.stateIconDanger]}>
            <AlertCircle size={25} color={missing ? colors.orange : colors.danger} />
          </View>
          <Text style={styles.stateTitle}>
            {missing ? 'Product not found' : 'Product could not be opened'}
          </Text>
          <Text style={styles.stateText}>
            {missing
              ? 'This product may have been removed during a recent sync.'
              : loadError || 'The saved product could not be read.'}
          </Text>
          {!missing ? (
            <Button
              label="Try again"
              onPress={() => setLoadAttempt((attempt) => attempt + 1)}
              style={styles.stateButton}
            />
          ) : null}
          <Button
            label="Back to products"
            onPress={() => router.back()}
            style={styles.stateButton}
            variant="secondary"
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen contentContainerStyle={styles.content}>
      {header}

      {!canWrite ? (
        <View accessibilityRole="alert" style={styles.notice}>
          <AlertCircle size={18} color={colors.warningInk} />
          <Text style={styles.noticeText}>
            You can view this product, but your current role cannot change inventory records.
          </Text>
        </View>
      ) : null}

      <View style={styles.productSummary}>
        <View style={styles.productIcon}>
          {values.type === 'service' ? (
            <Wrench size={25} color={colors.orange} />
          ) : (
            <Package size={25} color={colors.orange} />
          )}
        </View>
        <View style={styles.flex}>
          <Text numberOfLines={1} style={styles.productName}>
            {productName}
          </Text>
          <Text style={styles.productMeta}>
            {values.type === 'service' ? 'Service catalogue entry' : 'Stock item'}
          </Text>
        </View>
        <View style={styles.typeBadge}>
          <Text style={styles.typeBadgeText}>{values.type.toLocaleUpperCase()}</Text>
        </View>
      </View>

      <View style={styles.sectionHeading}>
        <View style={[styles.sectionIcon, styles.photoIcon]}>
          <Images size={18} color={colors.secondary} />
        </View>
        <View style={styles.flex}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Product photos
          </Text>
          <Text style={styles.sectionHint}>Optimised below 2 MB and saved offline until upload</Text>
        </View>
        {mediaBusy ? <ActivityIndicator size="small" color={colors.primary} /> : null}
      </View>
      <View style={styles.photoCard}>
        <View style={styles.primaryPhoto}>
          {primaryImage ? (
            <Image source={{ uri: primaryImage }} contentFit="cover" style={styles.primaryPhotoImage} />
          ) : (
            <View style={styles.photoPlaceholder}>
              <Images size={28} color={colors.inkMuted} />
              <Text style={styles.photoPlaceholderTitle}>Primary product photo</Text>
              <Text style={styles.photoPlaceholderText}>Used in POS and the online store</Text>
            </View>
          )}
          {primaryImage && canWrite && (primaryDraft || queuedPrimary) ? (
            <Pressable
              accessibilityLabel="Remove primary product photo"
              accessibilityRole="button"
              onPress={() => void removePrimaryImage()}
              style={({ pressed }) => [styles.removePhoto, pressed && styles.pressed]}
            >
              <Trash2 size={15} color={colors.white} />
            </Pressable>
          ) : null}
          {queuedPrimary && !primaryDraft ? (
            <View style={styles.photoQueueBadge}>
              <Text style={styles.photoQueueBadgeText}>
                {queuedPrimary.status === 'failed' ? 'RETRYING' : 'ON DEVICE'}
              </Text>
            </View>
          ) : null}
        </View>
        {canWrite ? (
          <View style={styles.photoActions}>
            <Pressable
              accessibilityRole="button"
              disabled={mediaBusy}
              onPress={() =>
                void runMediaAction(async () => {
                  await replacePrimaryDraft(await takeProductPhoto('primary'));
                })
              }
              style={({ pressed }) => [styles.photoAction, pressed && styles.pressed]}
            >
              <Camera size={17} color={colors.primary} />
              <Text style={styles.photoActionText}>Take photo</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={mediaBusy}
              onPress={() =>
                void runMediaAction(async () => {
                  const selected = await chooseProductPhotos('primary', 1);
                  await replacePrimaryDraft(selected[0] ?? null);
                })
              }
              style={({ pressed }) => [styles.photoAction, pressed && styles.pressed]}
            >
              <Images size={17} color={colors.primary} />
              <Text style={styles.photoActionText}>Choose gallery</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.galleryHeader}>
          <View style={styles.flex}>
            <Text style={styles.galleryTitle}>Gallery (optional)</Text>
            <Text style={styles.galleryHint}>{galleryImages.length} of {MAX_PRODUCT_GALLERY_IMAGES} photos</Text>
          </View>
          {canWrite && galleryImages.length < MAX_PRODUCT_GALLERY_IMAGES ? (
            <View style={styles.galleryActions}>
              <Pressable
                accessibilityLabel="Take gallery photo"
                accessibilityRole="button"
                disabled={mediaBusy}
                onPress={() =>
                  void runMediaAction(async () => {
                    const photo = await takeProductPhoto('gallery');
                    if (photo) addGalleryDrafts([photo]);
                  })
                }
                style={({ pressed }) => [styles.galleryAction, pressed && styles.pressed]}
              >
                <Camera size={16} color={colors.primary} />
              </Pressable>
              <Pressable
                accessibilityLabel="Choose gallery photos"
                accessibilityRole="button"
                disabled={mediaBusy}
                onPress={() =>
                  void runMediaAction(async () => {
                    const available = MAX_PRODUCT_GALLERY_IMAGES - galleryImages.length;
                    addGalleryDrafts(await chooseProductPhotos('gallery', available));
                  })
                }
                style={({ pressed }) => [styles.galleryAction, pressed && styles.pressed]}
              >
                <Images size={16} color={colors.primary} />
              </Pressable>
            </View>
          ) : null}
        </View>
        {galleryImages.length ? (
          <View style={styles.galleryGrid}>
            {galleryImages.map((media) => (
              <View key={media.key} style={styles.galleryPhoto}>
                <Image source={{ uri: media.uri }} contentFit="cover" style={styles.galleryPhotoImage} />
                {canWrite && media.kind !== 'remote' ? (
                  <Pressable
                    accessibilityLabel="Remove gallery photo"
                    accessibilityRole="button"
                    onPress={() => void removeDisplayMedia(media)}
                    style={({ pressed }) => [styles.galleryRemove, pressed && styles.pressed]}
                  >
                    <X size={12} color={colors.white} />
                  </Pressable>
                ) : null}
                {media.kind === 'queued' ? <View style={styles.queuedDot} /> : null}
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.galleryEmpty}>Add alternate angles or packaging photos for e-commerce.</Text>
        )}
      </View>

      <View style={styles.sectionHeading}>
        <View style={styles.sectionIcon}>
          <Box size={18} color={colors.orange} />
        </View>
        <View style={styles.flex}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Product type
          </Text>
          <Text style={styles.sectionHint}>Choose how this entry behaves in Ballie</Text>
        </View>
      </View>
      <View accessibilityRole="radiogroup" style={styles.typeSegments}>
        {(
          [
            ['item', Package, 'Physical goods and stock'],
            ['service', Wrench, 'Work, fees and services'],
          ] as const
        ).map(([type, Icon, description]) => {
          const selected = values.type === type;
          return (
            <Pressable
              key={type}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: !canWrite }}
              disabled={!canWrite}
              onPress={() => chooseType(type)}
              style={({ pressed }) => [
                styles.typeChoice,
                selected && styles.typeChoiceSelected,
                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.typeChoiceIcon, selected && styles.typeChoiceIconSelected]}>
                <Icon size={20} color={selected ? colors.white : colors.orange} />
              </View>
              <Text style={[styles.typeChoiceTitle, selected && styles.selectedText]}>
                {type === 'item' ? 'Item' : 'Service'}
              </Text>
              <Text numberOfLines={2} style={styles.typeChoiceText}>
                {description}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.sectionHeading}>
        <View style={styles.sectionIcon}>
          <Tag size={18} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Basic information
          </Text>
          <Text style={styles.sectionHint}>Identity and catalogue organisation</Text>
        </View>
      </View>
      <View style={styles.formCard}>
        <FormField
          editable={canWrite}
          error={errors.name}
          label="Product name *"
          onChangeText={(value) => update('name', value)}
          placeholder={
            values.type === 'service' ? 'e.g. Installation service' : 'e.g. Paper carton'
          }
          value={values.name}
        />
        <FormField
          autoCapitalize="characters"
          editable={canWrite}
          label="SKU (optional)"
          onChangeText={(value) => update('sku', value)}
          placeholder="Leave blank or generate one"
          value={values.sku}
        />
        {canWrite ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => update('sku', generatedProductSku(values.name))}
            style={({ pressed }) => [styles.generateButton, pressed && styles.pressed]}
          >
            <RefreshCw size={14} color={colors.primary} />
            <Text style={styles.generateText}>Generate SKU</Text>
          </Pressable>
        ) : null}
        <ChoiceField
          disabled={!canWrite}
          helper={
            unsyncedCategories
              ? `${unsyncedCategories} new categor${unsyncedCategories === 1 ? 'y is' : 'ies are'} waiting to sync before selection.`
              : undefined
          }
          label="Category (optional)"
          onChange={(value) => update('categoryId', value)}
          options={categoryOptions}
          placeholder="Choose a category"
          value={values.categoryId}
        />
        <FormField
          editable={canWrite}
          label="Brand (optional)"
          onChangeText={(value) => update('brand', value)}
          placeholder="Manufacturer or brand"
          value={values.brand}
        />
        <FormField
          editable={canWrite}
          label="Description (optional)"
          multiline
          numberOfLines={3}
          onChangeText={(value) => update('description', value)}
          placeholder="Short product or service description"
          style={styles.descriptionInput}
          value={values.description}
        />
      </View>

      <View style={styles.sectionHeading}>
        <View style={[styles.sectionIcon, styles.priceIcon]}>
          <Coins size={18} color={colors.secondary} />
        </View>
        <View style={styles.flex}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Pricing
          </Text>
          <Text style={styles.sectionHint}>Amounts display with thousands separators</Text>
        </View>
      </View>
      <View style={styles.formCard}>
        <AmountField
          editable={canWrite}
          error={errors.purchaseRate}
          label={values.type === 'service' ? 'Service cost *' : 'Purchase rate / net cost *'}
          onChangeText={(value) => update('purchaseRate', value)}
          placeholder="0.00"
          value={values.purchaseRate}
        />
        <AmountField
          editable={canWrite}
          error={errors.salesRate}
          label={values.type === 'service' ? 'Service rate *' : 'Sales rate *'}
          onChangeText={(value) => update('salesRate', value)}
          placeholder="0.00"
          value={values.salesRate}
        />
        <AmountField
          editable={canWrite}
          error={errors.mrp}
          label="MRP (optional)"
          onChangeText={(value) => update('mrp', value)}
          placeholder="Maximum retail price"
          value={values.mrp}
        />
      </View>

      <View style={styles.sectionHeading}>
        <View style={[styles.sectionIcon, styles.unitIcon]}>
          <Ruler size={18} color={colors.orange} />
        </View>
        <View style={styles.flex}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Primary unit
          </Text>
          <Text style={styles.sectionHint}>Optional unit used on transactions</Text>
        </View>
      </View>
      <View style={styles.formCardCompact}>
        <ChoiceField
          disabled={!canWrite}
          helper={
            unsyncedUnits
              ? `${unsyncedUnits} new unit${unsyncedUnits === 1 ? ' is' : 's are'} waiting to sync before selection.`
              : undefined
          }
          label="Unit"
          onChange={(value) => update('primaryUnitId', value)}
          options={unitOptions}
          placeholder="Choose a unit"
          value={values.primaryUnitId}
        />
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: advancedExpanded }}
        onPress={() => setAdvancedExpanded((expanded) => !expanded)}
        style={({ pressed }) => [styles.collapseToggle, pressed && styles.pressed]}
      >
        <View style={styles.advancedIcon}>
          <Barcode size={19} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.collapseTitle}>Additional information</Text>
          <Text style={styles.collapseText}>
            {values.barcode || values.hsnCode ? 'Identifiers added' : 'Barcode and HSN/SAC'}
          </Text>
        </View>
        {advancedExpanded ? (
          <ChevronUp size={19} color={colors.primary} />
        ) : (
          <ChevronDown size={19} color={colors.inkMuted} />
        )}
      </Pressable>
      {advancedExpanded ? (
        <View style={styles.formCardCollapsed}>
          <FormField
            autoCapitalize="characters"
            editable={canWrite}
            label="Barcode (optional)"
            onChangeText={(value) => update('barcode', value)}
            placeholder="Scan or enter barcode"
            value={values.barcode}
          />
          <FormField
            autoCapitalize="characters"
            editable={canWrite}
            label="HSN / SAC code (optional)"
            onChangeText={(value) => update('hsnCode', value)}
            placeholder="Tax classification code"
            value={values.hsnCode}
          />
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: commerceExpanded }}
        onPress={() => setCommerceExpanded((expanded) => !expanded)}
        style={({ pressed }) => [styles.collapseToggle, pressed && styles.pressed]}
      >
        <View style={[styles.advancedIcon, styles.commerceIcon]}>
          <ShoppingBag size={19} color={colors.secondary} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.collapseTitle}>POS &amp; online store</Text>
          <Text style={styles.collapseText}>
            Optional tax, storefront details and visibility
          </Text>
        </View>
        {commerceExpanded ? (
          <ChevronUp size={19} color={colors.primary} />
        ) : (
          <ChevronDown size={19} color={colors.inkMuted} />
        )}
      </Pressable>
      {commerceExpanded ? (
        <View style={styles.commerceCard}>
          <View style={styles.commerceSubheading}>
            <View style={styles.commerceSubheadingIcon}>
              <Percent size={16} color={colors.orange} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.commerceSubheadingTitle}>POS tax</Text>
              <Text style={styles.commerceSubheadingText}>
                Photo, sales rate and barcode already make this item POS-ready.
              </Text>
            </View>
          </View>
          <FormField
            editable={canWrite}
            error={errors.taxRate}
            keyboardType="decimal-pad"
            label="Tax rate % (optional)"
            onChangeText={(value) => update('taxRate', value)}
            placeholder="e.g. 7.5"
            value={values.taxRate}
          />
          <SwitchRow
            description="The sales rate already includes the tax amount"
            disabled={!canWrite}
            label="Tax-inclusive price"
            onChange={(value) => update('taxInclusive', value)}
            value={values.taxInclusive}
          />

          <View style={styles.commerceDivider} />
          <View style={styles.commerceSubheading}>
            <View style={[styles.commerceSubheadingIcon, styles.storefrontIcon]}>
              <Globe2 size={16} color={colors.primary} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.commerceSubheadingTitle}>Online store</Text>
              <Text style={styles.commerceSubheadingText}>
                Kept private until you explicitly enable online visibility.
              </Text>
            </View>
          </View>
          <FormField
            autoCapitalize="none"
            autoCorrect={false}
            editable={canWrite}
            error={errors.slug}
            label="URL slug (optional)"
            onChangeText={(value) => update('slug', value.toLocaleLowerCase())}
            placeholder="premium-paper-box"
            value={values.slug}
          />
          <FormField
            editable={canWrite}
            error={errors.shortDescription}
            label={`Short description (optional) · ${values.shortDescription.length}/500`}
            maxLength={500}
            multiline
            numberOfLines={3}
            onChangeText={(value) => update('shortDescription', value)}
            placeholder="Brief copy shown on product cards"
            style={styles.descriptionInput}
            value={values.shortDescription}
          />
          <FormField
            editable={canWrite}
            label="Long description (optional)"
            multiline
            numberOfLines={5}
            onChangeText={(value) => update('longDescription', value)}
            placeholder="Detailed product information for customers"
            style={styles.longDescriptionInput}
            value={values.longDescription}
          />
          <View style={styles.onlineOptions}>
            <SwitchRow
              description="Publish this product to enabled e-commerce channels"
              disabled={!canWrite}
              label="Visible online"
              onChange={(value) => update('isVisibleOnline', value)}
              value={values.isVisibleOnline}
            />
            <View style={styles.switchDivider} />
            <SwitchRow
              description="Highlight this product in featured collections"
              disabled={!canWrite}
              label="Featured product"
              onChange={(value) => update('isFeatured', value)}
              value={values.isFeatured}
            />
          </View>
        </View>
      ) : null}

      <View style={styles.sectionHeading}>
        <View style={[styles.sectionIcon, styles.optionsIcon]}>
          <Settings2 size={18} color={colors.pink} />
        </View>
        <View style={styles.flex}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Product options
          </Text>
          <Text style={styles.sectionHint}>Availability across sales and purchasing</Text>
        </View>
      </View>
      <View style={styles.optionsCard}>
        <SwitchRow
          description="Show this entry in active catalogue lists"
          disabled={!canWrite}
          label="Active"
          onChange={(value) => update('isActive', value)}
          value={values.isActive}
        />
        <View style={styles.switchDivider} />
        <SwitchRow
          description="Allow selection on sales documents"
          disabled={!canWrite}
          label="Saleable"
          onChange={(value) => update('isSaleable', value)}
          value={values.isSaleable}
        />
        <View style={styles.switchDivider} />
        <SwitchRow
          description="Allow selection on purchase documents"
          disabled={!canWrite}
          label="Purchasable"
          onChange={(value) => update('isPurchasable', value)}
          value={values.isPurchasable}
        />
      </View>

      <View style={styles.stockNotice}>
        <View style={styles.stockNoticeIcon}>
          <Box size={18} color={values.type === 'service' ? colors.primary : colors.orange} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.stockNoticeTitle}>
            {values.type === 'service' ? 'Services do not track stock' : 'Stock stays controlled'}
          </Text>
          <Text style={styles.stockNoticeText}>
            {values.type === 'service'
              ? 'This service will not create inventory quantities.'
              : 'Use Stock journal or Physical stock for opening balances and quantity changes.'}
          </Text>
        </View>
        <ChevronRight size={18} color={colors.inkMuted} />
      </View>

      {canWrite ? (
        <Button
          label={record ? 'Save changes' : 'Add product'}
          loading={saving}
          onPress={() => void save()}
          style={styles.saveButton}
        />
      ) : null}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingBottom: 54 },
    flex: { flex: 1, minWidth: 0 },
    pressed: { opacity: 0.8, transform: [{ scale: 0.988 }] },
    disabled: { opacity: 0.55 },
    notice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      marginTop: 10,
      padding: 12,
      borderRadius: radius.md,
      backgroundColor: colors.warningSoft,
    },
    noticeText: { flex: 1, color: colors.warningInk, fontSize: 11, lineHeight: 17 },
    productSummary: {
      minHeight: 82,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginTop: 12,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    productIcon: {
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 16,
      backgroundColor: colors.orangeSoft,
    },
    productName: { color: colors.ink, fontSize: 15, fontWeight: '900' },
    productMeta: { color: colors.inkMuted, fontSize: 10, marginTop: 4 },
    typeBadge: {
      paddingHorizontal: 9,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.orangeSoft,
    },
    typeBadgeText: { color: colors.orange, fontSize: 8, fontWeight: '900' },
    sectionHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 23,
      marginBottom: 9,
    },
    sectionIcon: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    priceIcon: { backgroundColor: colors.secondarySoft },
    photoIcon: { backgroundColor: colors.secondarySoft },
    unitIcon: { backgroundColor: colors.orangeSoft },
    optionsIcon: { backgroundColor: colors.pinkSoft },
    sectionTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
    sectionHint: { color: colors.inkMuted, fontSize: 9, lineHeight: 13, marginTop: 2 },
    typeSegments: { flexDirection: 'row', gap: 10 },
    typeChoice: {
      flex: 1,
      minHeight: 112,
      padding: 13,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    typeChoiceSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    typeChoiceIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.orangeSoft,
    },
    typeChoiceIconSelected: { backgroundColor: colors.primary },
    typeChoiceTitle: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: 9 },
    typeChoiceText: { color: colors.inkMuted, fontSize: 9, lineHeight: 13, marginTop: 3 },
    selectedText: { color: colors.primary },
    photoCard: {
      padding: 13,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    primaryPhoto: {
      height: 184,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.canvas,
    },
    primaryPhotoImage: { width: '100%', height: '100%' },
    photoPlaceholder: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 18,
    },
    photoPlaceholderTitle: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: 8 },
    photoPlaceholderText: { color: colors.inkMuted, fontSize: 9, marginTop: 3 },
    removePhoto: {
      position: 'absolute',
      top: 10,
      right: 10,
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: 'rgba(9,13,22,0.72)',
    },
    photoQueueBadge: {
      position: 'absolute',
      left: 10,
      bottom: 10,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(9,13,22,0.72)',
    },
    photoQueueBadgeText: { color: colors.white, fontSize: 8, fontWeight: '900' },
    photoActions: { flexDirection: 'row', gap: 9, marginTop: 10 },
    photoAction: {
      flex: 1,
      minHeight: 43,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
    },
    photoActionText: { color: colors.primary, fontSize: 10, fontWeight: '900' },
    galleryHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 18,
    },
    galleryTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    galleryHint: { color: colors.inkMuted, fontSize: 9, marginTop: 2 },
    galleryActions: { flexDirection: 'row', gap: 7 },
    galleryAction: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    galleryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
    galleryPhoto: {
      width: 76,
      height: 76,
      overflow: 'hidden',
      borderRadius: 13,
      backgroundColor: colors.canvas,
    },
    galleryPhotoImage: { width: '100%', height: '100%' },
    galleryRemove: {
      position: 'absolute',
      top: 5,
      right: 5,
      width: 24,
      height: 24,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 9,
      backgroundColor: 'rgba(9,13,22,0.72)',
    },
    queuedDot: {
      position: 'absolute',
      left: 7,
      bottom: 7,
      width: 8,
      height: 8,
      borderWidth: 2,
      borderColor: colors.white,
      borderRadius: 4,
      backgroundColor: colors.warning,
    },
    galleryEmpty: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 9 },
    formCard: {
      padding: 16,
      paddingBottom: 2,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    formCardCompact: {
      padding: 16,
      paddingBottom: 1,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    formCardCollapsed: {
      marginTop: 8,
      padding: 16,
      paddingBottom: 2,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    descriptionInput: { minHeight: 84 },
    longDescriptionInput: { minHeight: 124 },
    generateButton: {
      alignSelf: 'flex-end',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 34,
      paddingHorizontal: 11,
      marginTop: -10,
      marginBottom: 15,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    generateText: { color: colors.primary, fontSize: 10, fontWeight: '900' },
    choiceGroup: { marginBottom: 16 },
    inputLabel: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 7 },
    choiceField: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    choiceValue: { color: colors.ink, fontSize: 15, fontWeight: '700' },
    placeholder: { color: colors.inkMuted, fontWeight: '500' },
    choiceDetail: { color: colors.inkMuted, fontSize: 9, marginTop: 2 },
    fieldHelper: { color: colors.warningInk, fontSize: 9, lineHeight: 13, marginTop: 5 },
    collapseToggle: {
      minHeight: 66,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      marginTop: 23,
      padding: 13,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    advancedIcon: {
      width: 39,
      height: 39,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
    },
    commerceIcon: { backgroundColor: colors.secondarySoft },
    collapseTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
    collapseText: { color: colors.inkMuted, fontSize: 9, marginTop: 3 },
    commerceCard: {
      marginTop: 8,
      padding: 16,
      paddingBottom: 4,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    commerceSubheading: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginBottom: 14,
    },
    commerceSubheadingIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.orangeSoft,
    },
    storefrontIcon: { backgroundColor: colors.primarySoft },
    commerceSubheadingTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    commerceSubheadingText: { color: colors.inkMuted, fontSize: 9, lineHeight: 13, marginTop: 2 },
    commerceDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: 18 },
    onlineOptions: { marginTop: -5 },
    optionsCard: {
      paddingHorizontal: 15,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    switchRow: {
      minHeight: 74,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 11,
    },
    switchLabel: { color: colors.ink, fontSize: 13, fontWeight: '900' },
    switchDescription: { color: colors.inkMuted, fontSize: 9, lineHeight: 13, marginTop: 3 },
    switchDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
    stockNotice: {
      minHeight: 76,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      marginTop: 20,
      padding: 13,
      borderWidth: 1,
      borderColor: colors.orangeSoft,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    stockNoticeIcon: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.orangeSoft,
    },
    stockNoticeTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    stockNoticeText: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 3 },
    saveButton: { marginTop: 20 },
    stateCard: {
      alignItems: 'center',
      marginTop: 28,
      paddingHorizontal: 24,
      paddingVertical: 38,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    stateIcon: {
      width: 52,
      height: 52,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 17,
      backgroundColor: colors.orangeSoft,
    },
    stateIconDanger: { backgroundColor: colors.dangerSoft },
    stateTitle: {
      color: colors.ink,
      fontSize: 17,
      fontWeight: '900',
      textAlign: 'center',
      marginTop: 14,
    },
    stateText: {
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
      marginTop: 6,
    },
    stateButton: { alignSelf: 'stretch', marginTop: 14 },
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(9,13,22,0.55)' },
    selectorSheet: {
      maxHeight: '76%',
      padding: 18,
      paddingBottom: 28,
      borderTopLeftRadius: radius.lg,
      borderTopRightRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    selectorHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    selectorTitle: { color: colors.ink, fontSize: 17, fontWeight: '900' },
    selectorSubtitle: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, marginTop: 3 },
    closeButton: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.canvas,
    },
    selectorSearch: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      marginTop: 15,
      paddingHorizontal: 13,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.canvas,
    },
    selectorSearchInput: { flex: 1, minWidth: 0, color: colors.ink, fontSize: 14 },
    selectorList: { marginTop: 10 },
    selectorOption: {
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 13,
      paddingVertical: 9,
      borderRadius: radius.md,
    },
    selectorOptionActive: { backgroundColor: colors.primarySoft },
    selectorOptionText: { color: colors.ink, fontSize: 13, fontWeight: '800' },
    clearChoice: { color: colors.danger, fontSize: 12, fontWeight: '800' },
    selectorEmpty: { alignItems: 'center', paddingVertical: 30, paddingHorizontal: 20 },
    selectorEmptyTitle: { color: colors.ink, fontSize: 14, fontWeight: '900', marginBottom: 4 },
  });
