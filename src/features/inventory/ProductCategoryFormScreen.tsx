import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertCircle,
  Camera,
  Check,
  ChevronDown,
  ImageIcon,
  Images,
  Layers3,
  Search,
  Tag,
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
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { Screen } from '@/components/ui/Screen';
import {
  enqueueCategoryImage,
  listCategoryImageOutbox,
  removeCategoryImageOutboxItem,
  type CategoryImageOutboxItem,
} from '@/database/category-image-outbox';
import {
  getRecord,
  listAllRecords,
  saveOfflineCreateOnlyRecord,
  saveOfflineRecord,
  type LocalRecord,
} from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import {
  buildProductCategoryPayload,
  emptyProductCategoryForm,
  validateProductCategoryForm,
  type ProductCategoryFormErrors,
  type ProductCategoryFormValues,
} from '@/features/inventory/product-category-form';
import {
  chooseProductPhotos,
  discardProductMediaDraft,
  takeProductPhoto,
  type ProductMediaDraft,
} from '@/features/inventory/product-media-picker';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type LoadState = 'ready' | 'loading' | 'not-found' | 'error';
type ParentOption = { id: string; name: string; path: string };

function routeValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function serverId(record: LocalRecord): string | null {
  const value = record.serverId ?? record.data.id;
  return value == null || String(value).trim() === '' ? null : String(value);
}

function ParentCategoryField({
  disabled,
  onChange,
  options,
  value,
}: {
  disabled: boolean;
  onChange: (value: string) => void;
  options: ParentOption[];
  value: string;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const selected = options.find((option) => option.id === value);
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return needle
      ? options.filter((option) => option.path.toLocaleLowerCase().includes(needle))
      : options;
  }, [options, search]);
  const close = () => {
    setOpen(false);
    setSearch('');
  };

  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>Parent category (optional)</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.selectField,
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}
      >
        <View style={styles.selectIcon}>
          <Layers3 size={17} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text numberOfLines={1} style={[styles.selectValue, !selected && styles.placeholder]}>
            {selected?.name ?? 'No parent — root category'}
          </Text>
          <Text numberOfLines={1} style={styles.selectHint}>
            {selected?.path ?? 'Show at the top category level'}
          </Text>
        </View>
        <ChevronDown size={18} color={colors.inkMuted} />
      </Pressable>

      <Modal transparent animationType="fade" visible={open} onRequestClose={close}>
        <Pressable accessibilityLabel="Close parent picker" onPress={close} style={styles.backdrop}>
          <Pressable onPress={() => {}} style={styles.selectorSheet}>
            <View style={styles.selectorHeader}>
              <View style={styles.flex}>
                <Text style={styles.selectorTitle}>Parent category</Text>
                <Text style={styles.selectorSubtitle}>Build a simple product hierarchy</Text>
              </View>
              <Pressable accessibilityLabel="Close" onPress={close} style={styles.closeButton}>
                <X size={19} color={colors.ink} />
              </Pressable>
            </View>
            <View style={styles.searchBox}>
              <Search size={17} color={colors.inkMuted} />
              <TextInput
                autoCapitalize="none"
                autoFocus
                onChangeText={setSearch}
                placeholder="Search categories"
                placeholderTextColor={colors.inkMuted}
                style={styles.searchInput}
                value={search}
              />
            </View>
            <Pressable
              onPress={() => {
                onChange('');
                close();
              }}
              style={[styles.optionRow, !value && styles.optionSelected]}
            >
              <View style={styles.optionIcon}>
                <Layers3 size={17} color={colors.primary} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.optionTitle}>No parent</Text>
                <Text style={styles.optionText}>Create a root category</Text>
              </View>
              {!value ? <Check size={18} color={colors.primary} /> : null}
            </Pressable>
            <FlatList
              contentContainerStyle={styles.optionListContent}
              data={filtered}
              keyboardShouldPersistTaps="handled"
              keyExtractor={(option) => option.id}
              ListEmptyComponent={<Text style={styles.emptyOptions}>No matching category.</Text>}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => {
                    onChange(item.id);
                    close();
                  }}
                  style={[styles.optionRow, item.id === value && styles.optionSelected]}
                >
                  <View style={styles.optionIcon}>
                    <Tag size={17} color={colors.primary} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.optionTitle}>{item.name}</Text>
                    <Text numberOfLines={1} style={styles.optionText}>
                      {item.path}
                    </Text>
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

export function ProductCategoryFormScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ syncUuid?: string | string[] }>();
  const recordId = routeValue(params.syncUuid);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const [record, setRecord] = useState<LocalRecord | null>(null);
  const [categories, setCategories] = useState<LocalRecord[]>([]);
  const [values, setValues] = useState<ProductCategoryFormValues>(emptyProductCategoryForm);
  const [errors, setErrors] = useState<ProductCategoryFormErrors>({});
  const [loadState, setLoadState] = useState<LoadState>(recordId ? 'loading' : 'ready');
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [imageDraft, setImageDraft] = useState<ProductMediaDraft | null>(null);
  const [queuedImage, setQueuedImage] = useState<CategoryImageOutboxItem | null>(null);
  const [savedCategorySyncUuid, setSavedCategorySyncUuid] = useState<string | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const canWrite = bootstrap?.sync.pushable_tables.includes('product_categories') === true;

  useEffect(() => {
    let active = true;
    if (!scopeKey) {
      return () => {
        active = false;
      };
    }

    void Promise.all([
      listAllRecords(scopeKey, 'product_categories'),
      recordId ? getRecord(scopeKey, 'product_categories', recordId) : Promise.resolve(null),
      recordId ? listCategoryImageOutbox(scopeKey, recordId) : Promise.resolve([]),
    ])
      .then(([savedCategories, found, queued]) => {
        if (!active) return;
        setCategories(savedCategories);
        setRecord(found);
        setQueuedImage(queued[0] ?? null);
        if (recordId && !found) {
          setLoadState('not-found');
          return;
        }
        if (found) {
          setValues({
            name: String(found.data.name ?? ''),
            description: String(found.data.description ?? ''),
            parentId: String(found.data.parent_id ?? ''),
            sortOrder: String(found.data.sort_order ?? 0),
            isActive: found.data.is_active !== false,
          });
        }
        setLoadState('ready');
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadError(error instanceof Error ? error.message : 'The category could not be opened.');
        setLoadState('error');
      });

    return () => {
      active = false;
    };
  }, [loadAttempt, recordId, scopeKey]);

  const parentOptions = useMemo<ParentOption[]>(() => {
    const currentServerId = record ? serverId(record) : null;
    return categories
      .flatMap((category) => {
        const id = serverId(category);
        if (!id || id === currentServerId) return [];
        const name = String(category.data.name ?? 'Unnamed category');
        return [
          {
            id,
            name,
            path: String(category.data.full_path ?? name),
          },
        ];
      })
      .sort((left, right) => left.path.localeCompare(right.path));
  }, [categories, record]);

  const imageUri =
    imageDraft?.uri ??
    queuedImage?.localUri ??
    (typeof record?.data.image_url === 'string' ? record.data.image_url : null);

  const update = <Key extends keyof ProductCategoryFormValues>(
    key: Key,
    value: ProductCategoryFormValues[Key],
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
    if (key === 'name' || key === 'sortOrder') {
      setErrors((current) => ({ ...current, [key]: undefined }));
    }
  };

  const replaceImageDraft = async (draft: ProductMediaDraft | null) => {
    const previous = imageDraft;
    setImageDraft(draft);
    if (previous && previous.clientMediaUuid !== draft?.clientMediaUuid) {
      await discardProductMediaDraft(previous);
    }
  };

  const runMediaAction = async (action: () => Promise<void>) => {
    if (!canWrite || mediaBusy) return;
    setMediaBusy(true);
    try {
      await action();
    } catch (error) {
      Alert.alert(
        'Could not prepare image',
        error instanceof Error ? error.message : 'Please choose another image.',
      );
    } finally {
      setMediaBusy(false);
    }
  };

  const removeLocalImage = async () => {
    if (!scopeKey) return;
    if (imageDraft) {
      await replaceImageDraft(null);
      return;
    }
    if (queuedImage) {
      await removeCategoryImageOutboxItem(scopeKey, queuedImage.clientMediaUuid);
      setQueuedImage(null);
    }
  };

  const save = async () => {
    if (!scopeKey || !canWrite || loadState !== 'ready') return;
    const nextErrors = validateProductCategoryForm(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      Alert.alert('Check category details', 'Complete the highlighted fields before saving.');
      return;
    }

    setSaving(true);
    let categorySaved = false;
    try {
      const payload = buildProductCategoryPayload(values);
      const previouslySavedCategory =
        !record && savedCategorySyncUuid
          ? await getRecord(scopeKey, 'product_categories', savedCategorySyncUuid)
          : null;
      const savedSyncUuid = record
        ? record.serverId
          ? await saveOfflineRecord({
              scopeKey,
              table: 'product_categories',
              data: payload,
              syncUuid: record.syncUuid,
              serverVersion: record.serverVersion,
              action: 'update',
            })
          : await saveOfflineCreateOnlyRecord({
              scopeKey,
              table: 'product_categories',
              data: payload,
              syncUuid: record.syncUuid,
            })
        : savedCategorySyncUuid && previouslySavedCategory?.syncStatus === 'synced'
          ? await saveOfflineRecord({
              scopeKey,
              table: 'product_categories',
              data: payload,
              syncUuid: savedCategorySyncUuid,
              serverVersion: previouslySavedCategory.serverVersion,
              action: 'update',
            })
          : savedCategorySyncUuid
            ? await saveOfflineCreateOnlyRecord({
                scopeKey,
                table: 'product_categories',
                data: payload,
                syncUuid: savedCategorySyncUuid,
              })
            : await saveOfflineRecord({
                scopeKey,
                table: 'product_categories',
                data: payload,
                action: 'create',
              });
      setSavedCategorySyncUuid(savedSyncUuid);
      categorySaved = true;
      if (imageDraft) {
        await enqueueCategoryImage({
          scopeKey,
          categorySyncUuid: savedSyncUuid,
          draft: imageDraft,
        });
        await discardProductMediaDraft(imageDraft);
        setImageDraft(null);
      }
      router.back();
      void sync();
    } catch (error) {
      Alert.alert(
        categorySaved ? 'Category saved without image' : 'Could not save category',
        categorySaved
          ? 'The category details are safe, but its image could not be queued. Please choose the image again.'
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
      title={recordId ? `${canWrite ? 'Edit' : 'View'} category` : 'New category'}
      subtitle="Inventory catalogue organisation"
      action={record ? <SyncStatusBadge status={record.syncStatus} /> : undefined}
    />
  );

  if (!scopeKey) {
    return (
      <Screen>
        {header}
        <View style={styles.stateCard}>
          <View style={styles.stateIcon}>
            <AlertCircle size={24} color={colors.danger} />
          </View>
          <Text style={styles.stateTitle}>Company session unavailable</Text>
          <Text style={styles.stateText}>
            Sign in to a company before opening or creating an inventory category.
          </Text>
          <Button label="Back to inventory" onPress={() => router.back()} variant="secondary" />
        </View>
      </Screen>
    );
  }

  if (recordId && loadState === 'loading') {
    return (
      <Screen>
        {header}
        <View style={styles.stateCard}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.stateTitle}>Opening category</Text>
          <Text style={styles.stateText}>Reading the saved inventory category.</Text>
        </View>
      </Screen>
    );
  }

  if (recordId && (loadState === 'not-found' || loadState === 'error')) {
    return (
      <Screen>
        {header}
        <View style={styles.stateCard}>
          <View style={styles.stateIcon}>
            <AlertCircle size={24} color={colors.danger} />
          </View>
          <Text style={styles.stateTitle}>
            {loadState === 'not-found' ? 'Category not found' : 'Category could not be opened'}
          </Text>
          <Text style={styles.stateText}>
            {loadState === 'not-found'
              ? 'It may have been removed during a recent sync.'
              : loadError}
          </Text>
          {loadState === 'error' ? (
            <Button
              label="Try again"
              onPress={() => setLoadAttempt((attempt) => attempt + 1)}
              style={styles.stateButton}
            />
          ) : null}
          <Button label="Back to categories" onPress={() => router.back()} variant="secondary" />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      {header}
      {!canWrite ? (
        <View style={styles.notice}>
          <AlertCircle size={18} color={colors.warningInk} />
          <Text style={styles.noticeText}>You can view this category, but cannot change it.</Text>
        </View>
      ) : null}

      <View style={styles.heroCard}>
        <View style={styles.heroIcon}>
          <Tag size={25} color={colors.white} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.heroEyebrow}>INVENTORY CATEGORY</Text>
          <Text numberOfLines={1} style={styles.heroTitle}>
            {values.name.trim() || 'New product category'}
          </Text>
          <Text style={styles.heroText}>Group products for inventory, reports and e-commerce.</Text>
        </View>
      </View>

      <View style={styles.sectionHeading}>
        <View style={styles.sectionIcon}>
          <ImageIcon size={18} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.sectionTitle}>Category image</Text>
          <Text style={styles.sectionHint}>Optional · recommended for the online store</Text>
        </View>
      </View>
      <View style={styles.imageCard}>
        <View style={styles.imagePreview}>
          {imageUri ? (
            <Image source={{ uri: imageUri }} contentFit="cover" style={styles.image} />
          ) : (
            <View style={styles.imagePlaceholder}>
              <ImageIcon size={34} color={colors.primary} />
              <Text style={styles.imagePlaceholderTitle}>No category image</Text>
              <Text style={styles.imagePlaceholderText}>Add a square or landscape image</Text>
            </View>
          )}
          {(imageDraft || queuedImage) && canWrite ? (
            <Pressable
              accessibilityLabel="Remove category image"
              onPress={() => void removeLocalImage()}
              style={styles.removeImage}
            >
              <Trash2 size={16} color={colors.white} />
            </Pressable>
          ) : null}
          {queuedImage && !imageDraft ? (
            <View style={styles.queueBadge}>
              <View
                style={[styles.queueDot, queuedImage.status === 'failed' && styles.queueDotFailed]}
              />
              <Text style={styles.queueText}>
                {queuedImage.status === 'failed' ? 'Retrying' : 'On device'}
              </Text>
            </View>
          ) : null}
        </View>
        {canWrite ? (
          <View style={styles.imageActions}>
            <Pressable
              disabled={mediaBusy}
              onPress={() =>
                void runMediaAction(async () => {
                  const photo = await takeProductPhoto('primary', 'category');
                  if (photo) await replaceImageDraft(photo);
                })
              }
              style={({ pressed }) => [styles.imageAction, pressed && styles.pressed]}
            >
              <Camera size={18} color={colors.primary} />
              <Text style={styles.imageActionText}>Take photo</Text>
            </Pressable>
            <Pressable
              disabled={mediaBusy}
              onPress={() =>
                void runMediaAction(async () => {
                  const selected = await chooseProductPhotos('primary', 1, 'category');
                  if (selected[0]) await replaceImageDraft(selected[0]);
                })
              }
              style={({ pressed }) => [styles.imageAction, pressed && styles.pressed]}
            >
              <Images size={18} color={colors.primary} />
              <Text style={styles.imageActionText}>Choose gallery</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <View style={styles.sectionHeading}>
        <View style={styles.sectionIcon}>
          <Tag size={18} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.sectionTitle}>Category details</Text>
          <Text style={styles.sectionHint}>Name, hierarchy and display order</Text>
        </View>
      </View>
      <View style={styles.formCard}>
        <FormField
          editable={canWrite}
          error={errors.name}
          label="Category name *"
          onChangeText={(value) => update('name', value)}
          placeholder="e.g. Finished goods"
          value={values.name}
        />
        <ParentCategoryField
          disabled={!canWrite}
          onChange={(value) => update('parentId', value)}
          options={parentOptions}
          value={values.parentId}
        />
        <FormField
          editable={canWrite}
          error={errors.sortOrder}
          keyboardType="number-pad"
          label="Sort order"
          onChangeText={(value) => update('sortOrder', value.replace(/[^0-9]/g, ''))}
          placeholder="0"
          value={values.sortOrder}
        />
        <FormField
          editable={canWrite}
          label="Description (optional)"
          multiline
          numberOfLines={3}
          onChangeText={(value) => update('description', value)}
          placeholder="Explain the products that belong in this category"
          style={styles.descriptionInput}
          value={values.description}
        />
        <View style={styles.switchRow}>
          <View style={styles.flex}>
            <Text style={styles.switchTitle}>Active category</Text>
            <Text style={styles.switchText}>Available when organising products</Text>
          </View>
          <Switch
            disabled={!canWrite}
            onValueChange={(value) => update('isActive', value)}
            thumbColor={colors.white}
            trackColor={{ false: colors.border, true: colors.primary }}
            value={values.isActive}
          />
        </View>
      </View>

      {canWrite ? (
        <View style={styles.saveArea}>
          <Button
            label={recordId ? 'Save category changes' : 'Create category'}
            loading={saving}
            onPress={() => void save()}
          />
          <Text style={styles.saveHint}>Saved offline first · the image uploads during sync</Text>
        </View>
      ) : null}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    pressed: { opacity: 0.82 },
    disabled: { opacity: 0.55 },
    placeholder: { color: colors.inkMuted, fontWeight: '500' },
    notice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      marginTop: 10,
      padding: 13,
      borderRadius: radius.md,
      backgroundColor: colors.warningSoft,
    },
    noticeText: { flex: 1, color: colors.warningInk, fontSize: 12, lineHeight: 18 },
    heroCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 13,
      marginTop: 12,
      padding: 18,
      borderRadius: radius.lg,
      backgroundColor: colors.primary,
      ...shadow.card,
    },
    heroIcon: {
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.md,
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    heroEyebrow: {
      color: 'rgba(255,255,255,0.72)',
      fontSize: 9,
      fontWeight: '900',
      letterSpacing: 1,
    },
    heroTitle: { color: colors.white, fontSize: 18, fontWeight: '900', marginTop: 3 },
    heroText: { color: 'rgba(255,255,255,0.78)', fontSize: 11, lineHeight: 16, marginTop: 4 },
    sectionHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 24,
      marginBottom: 10,
    },
    sectionIcon: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    sectionTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' },
    sectionHint: { color: colors.inkMuted, fontSize: 11, marginTop: 3 },
    imageCard: {
      padding: 14,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    imagePreview: {
      height: 190,
      overflow: 'hidden',
      borderRadius: radius.md,
      backgroundColor: colors.canvas,
    },
    image: { width: '100%', height: '100%' },
    imagePlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    imagePlaceholderTitle: { color: colors.ink, fontSize: 14, fontWeight: '800', marginTop: 9 },
    imagePlaceholderText: { color: colors.inkMuted, fontSize: 11, marginTop: 4 },
    removeImage: {
      position: 'absolute',
      top: 10,
      right: 10,
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      backgroundColor: 'rgba(20,25,36,0.72)',
    },
    queueBadge: {
      position: 'absolute',
      left: 10,
      bottom: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 9,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(20,25,36,0.76)',
    },
    queueDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.warning },
    queueDotFailed: { backgroundColor: colors.danger },
    queueText: { color: colors.white, fontSize: 10, fontWeight: '800' },
    imageActions: { flexDirection: 'row', gap: 9, marginTop: 11 },
    imageAction: {
      minHeight: 46,
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
    },
    imageActionText: { color: colors.primary, fontSize: 12, fontWeight: '800' },
    formCard: {
      padding: 16,
      paddingBottom: 2,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    descriptionInput: { minHeight: 92 },
    fieldGroup: { marginBottom: 16 },
    fieldLabel: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 7 },
    selectField: {
      minHeight: 58,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    selectIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.primarySoft,
    },
    selectValue: { color: colors.ink, fontSize: 14, fontWeight: '700' },
    selectHint: { color: colors.inkMuted, fontSize: 10, marginTop: 3 },
    switchRow: {
      minHeight: 66,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginBottom: 14,
      padding: 13,
      borderRadius: radius.md,
      backgroundColor: colors.canvas,
    },
    switchTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
    switchText: { color: colors.inkMuted, fontSize: 10, marginTop: 3 },
    saveArea: { marginTop: 22 },
    saveHint: { color: colors.inkMuted, fontSize: 11, textAlign: 'center', marginTop: 9 },
    stateCard: {
      alignItems: 'center',
      marginTop: 70,
      padding: 24,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    stateIcon: {
      width: 50,
      height: 50,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.md,
      backgroundColor: colors.dangerSoft,
    },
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
      marginBottom: 17,
    },
    stateButton: { alignSelf: 'stretch', marginBottom: 9 },
    backdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      padding: 14,
      backgroundColor: 'rgba(10,14,24,0.52)',
    },
    selectorSheet: {
      maxHeight: '76%',
      padding: 18,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    selectorHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
    selectorTitle: { color: colors.ink, fontSize: 18, fontWeight: '900' },
    selectorSubtitle: { color: colors.inkMuted, fontSize: 11, marginTop: 3 },
    closeButton: {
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
    optionList: { maxHeight: 340 },
    optionListContent: { paddingBottom: 16 },
    optionRow: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 10,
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
    optionText: { color: colors.inkMuted, fontSize: 10, marginTop: 3 },
    emptyOptions: {
      color: colors.inkMuted,
      fontSize: 12,
      textAlign: 'center',
      paddingVertical: 25,
    },
  });
