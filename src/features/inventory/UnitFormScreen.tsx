import { router, useLocalSearchParams } from 'expo-router';
import { AlertCircle, Check, ChevronDown, Ruler, Scale, Search, X } from 'lucide-react-native';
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
  getRecord,
  listAllRecords,
  saveOfflineCreateOnlyRecord,
  saveOfflineRecord,
  type LocalRecord,
} from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import {
  buildUnitPayload,
  emptyUnitForm,
  validateUnitForm,
  type UnitFormErrors,
  type UnitFormValues,
  type UnitType,
} from '@/features/inventory/unit-form';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type LoadState = 'ready' | 'loading' | 'not-found' | 'error';
type BaseUnitOption = { id: string; name: string; symbol: string; isActive: boolean };

function routeValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function serverId(record: LocalRecord): string | null {
  const value = record.serverId ?? record.data.id;
  return value == null || String(value).trim() === '' ? null : String(value);
}

function BaseUnitField({
  disabled,
  error,
  onChange,
  options,
  value,
}: {
  disabled: boolean;
  error?: string;
  onChange: (value: string) => void;
  options: BaseUnitOption[];
  value: string;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const selected = options.find((option) => option.id === value);
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    if (!needle) return options;
    return options.filter((option) =>
      `${option.name} ${option.symbol}`.toLocaleLowerCase().includes(needle),
    );
  }, [options, search]);
  const close = () => {
    setOpen(false);
    setSearch('');
  };

  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>Base unit *</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.selectField,
          error && styles.fieldError,
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}
      >
        <View style={styles.selectIcon}>
          <Scale size={17} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text numberOfLines={1} style={[styles.selectValue, !selected && styles.placeholder]}>
            {selected ? `${selected.name} (${selected.symbol})` : 'Choose a base unit'}
          </Text>
          <Text style={styles.selectHint}>The unit this measurement converts into</Text>
        </View>
        <ChevronDown size={18} color={colors.inkMuted} />
      </Pressable>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <Modal transparent animationType="fade" visible={open} onRequestClose={close}>
        <Pressable
          accessibilityLabel="Close base unit picker"
          onPress={close}
          style={styles.backdrop}
        >
          <Pressable onPress={() => {}} style={styles.selectorSheet}>
            <View style={styles.selectorHeader}>
              <View style={styles.flex}>
                <Text style={styles.selectorTitle}>Choose base unit</Text>
                <Text style={styles.selectorSubtitle}>
                  Only server-synced base units are available
                </Text>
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
                placeholder="Search base units"
                placeholderTextColor={colors.inkMuted}
                style={styles.searchInput}
                value={search}
              />
            </View>
            <FlatList
              contentContainerStyle={styles.optionListContent}
              data={filtered}
              keyboardShouldPersistTaps="handled"
              keyExtractor={(option) => option.id}
              ListEmptyComponent={
                <Text style={styles.emptyOptions}>
                  No synced base unit found. Create and sync a base unit first.
                </Text>
              }
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => {
                    onChange(item.id);
                    close();
                  }}
                  style={[styles.optionRow, item.id === value && styles.optionSelected]}
                >
                  <View style={styles.optionIcon}>
                    <Ruler size={17} color={colors.primary} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.optionTitle}>{item.name}</Text>
                    <Text style={styles.optionText}>
                      {item.symbol}
                      {item.isActive ? '' : ' - inactive'}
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

export function UnitFormScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ syncUuid?: string | string[] }>();
  const recordId = routeValue(params.syncUuid);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const [record, setRecord] = useState<LocalRecord | null>(null);
  const [units, setUnits] = useState<LocalRecord[]>([]);
  const [values, setValues] = useState<UnitFormValues>(emptyUnitForm);
  const [errors, setErrors] = useState<UnitFormErrors>({});
  const [loadState, setLoadState] = useState<LoadState>(recordId ? 'loading' : 'ready');
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [savedUnitSyncUuid, setSavedUnitSyncUuid] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const canWrite = bootstrap?.sync.pushable_tables.includes('units') === true;

  useEffect(() => {
    let active = true;
    if (!scopeKey) {
      return () => {
        active = false;
      };
    }

    void Promise.all([
      listAllRecords(scopeKey, 'units'),
      recordId ? getRecord(scopeKey, 'units', recordId) : Promise.resolve(null),
    ])
      .then(([savedUnits, found]) => {
        if (!active) return;
        setUnits(savedUnits);
        setRecord(found);
        if (recordId && !found) {
          setLoadState('not-found');
          return;
        }
        if (found) {
          const isBaseUnit = found.data.is_base_unit !== false;
          setValues({
            name: String(found.data.name ?? ''),
            symbol: String(found.data.symbol ?? ''),
            description: String(found.data.description ?? ''),
            unitType: isBaseUnit ? 'base' : 'derived',
            baseUnitId: String(found.data.base_unit_id ?? ''),
            conversionFactor: String(found.data.conversion_factor ?? 1),
            isActive: found.data.is_active !== false,
          });
        }
        setLoadError('');
        setLoadState('ready');
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadError(error instanceof Error ? error.message : 'The unit could not be opened.');
        setLoadState('error');
      });

    return () => {
      active = false;
    };
  }, [loadAttempt, recordId, scopeKey]);

  const baseOptions = useMemo<BaseUnitOption[]>(() => {
    const currentServerId = record ? serverId(record) : null;
    return units
      .flatMap((unit) => {
        const id = serverId(unit);
        if (!id || id === currentServerId || unit.data.is_base_unit !== true) return [];
        const isActive = unit.data.is_active !== false;
        if (!isActive && id !== values.baseUnitId) return [];
        return [
          {
            id,
            name: String(unit.data.name ?? 'Unnamed unit'),
            symbol: String(unit.data.symbol ?? ''),
            isActive,
          },
        ];
      })
      .sort((left, right) => left.name.localeCompare(right.name));
  }, [record, units, values.baseUnitId]);

  const selectedBase = baseOptions.find((option) => option.id === values.baseUnitId);

  const update = <Key extends keyof UnitFormValues>(key: Key, value: UnitFormValues[Key]) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const chooseType = (unitType: UnitType) => {
    setValues((current) => ({
      ...current,
      unitType,
      baseUnitId: unitType === 'base' ? '' : current.baseUnitId,
      conversionFactor: unitType === 'base' ? '1' : current.conversionFactor,
    }));
    setErrors((current) => ({
      ...current,
      baseUnitId: undefined,
      conversionFactor: undefined,
    }));
  };

  const save = async () => {
    if (!scopeKey || !canWrite || loadState !== 'ready') return;
    const nextErrors = validateUnitForm(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      Alert.alert('Check unit details', 'Complete the highlighted fields before saving.');
      return;
    }

    setSaving(true);
    try {
      const payload = buildUnitPayload(values);
      const previouslySavedUnit =
        !record && savedUnitSyncUuid ? await getRecord(scopeKey, 'units', savedUnitSyncUuid) : null;
      const savedSyncUuid = record
        ? record.serverId
          ? await saveOfflineRecord({
              scopeKey,
              table: 'units',
              data: payload,
              syncUuid: record.syncUuid,
              serverVersion: record.serverVersion,
              action: 'update',
            })
          : await saveOfflineCreateOnlyRecord({
              scopeKey,
              table: 'units',
              data: payload,
              syncUuid: record.syncUuid,
            })
        : savedUnitSyncUuid && previouslySavedUnit?.syncStatus === 'synced'
          ? await saveOfflineRecord({
              scopeKey,
              table: 'units',
              data: payload,
              syncUuid: savedUnitSyncUuid,
              serverVersion: previouslySavedUnit.serverVersion,
              action: 'update',
            })
          : savedUnitSyncUuid
            ? await saveOfflineCreateOnlyRecord({
                scopeKey,
                table: 'units',
                data: payload,
                syncUuid: savedUnitSyncUuid,
              })
            : await saveOfflineRecord({
                scopeKey,
                table: 'units',
                data: payload,
                action: 'create',
              });
      setSavedUnitSyncUuid(savedSyncUuid);
      router.back();
      void sync();
    } catch (error) {
      Alert.alert(
        'Could not save unit',
        error instanceof Error ? error.message : 'Your changes were not stored. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const header = (
    <AppHeader
      back
      title={recordId ? `${canWrite ? 'Edit' : 'View'} unit` : 'New unit'}
      subtitle="Inventory measurement setup"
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
            Sign in to a company before managing inventory units.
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
          <Text style={styles.stateTitle}>Opening unit</Text>
          <Text style={styles.stateText}>Reading the saved inventory measurement.</Text>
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
            {loadState === 'not-found' ? 'Unit not found' : 'Unit could not be opened'}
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
          <Button label="Back to units" onPress={() => router.back()} variant="secondary" />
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
          <Text style={styles.noticeText}>You can view this unit, but cannot change it.</Text>
        </View>
      ) : null}

      <View style={styles.heroCard}>
        <View style={styles.heroIcon}>
          <Ruler size={25} color={colors.white} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.heroEyebrow}>INVENTORY UNIT</Text>
          <Text numberOfLines={1} style={styles.heroTitle}>
            {values.name.trim() || 'New measurement unit'}
          </Text>
          <Text style={styles.heroText}>Define how products are counted, sold and converted.</Text>
        </View>
      </View>

      <View style={styles.sectionHeading}>
        <View style={styles.sectionIcon}>
          <Scale size={18} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.sectionTitle}>Unit type</Text>
          <Text style={styles.sectionHint}>Choose a standalone or converted measurement</Text>
        </View>
      </View>
      <View style={styles.typeRow}>
        {[
          {
            type: 'base' as const,
            title: 'Base unit',
            text: 'A fundamental measure such as kg, metre or litre.',
          },
          {
            type: 'derived' as const,
            title: 'Derived unit',
            text: 'Converts into an existing base unit, such as gram to kg.',
          },
        ].map((option) => {
          const selected = values.unitType === option.type;
          return (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: !canWrite }}
              disabled={!canWrite}
              key={option.type}
              onPress={() => chooseType(option.type)}
              style={({ pressed }) => [
                styles.typeCard,
                selected && styles.typeCardSelected,
                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.typeCheck, selected && styles.typeCheckSelected]}>
                {selected ? <Check size={14} color={colors.white} /> : null}
              </View>
              <Text style={[styles.typeTitle, selected && styles.typeTitleSelected]}>
                {option.title}
              </Text>
              <Text style={styles.typeText}>{option.text}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.sectionHeading}>
        <View style={styles.sectionIcon}>
          <Ruler size={18} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.sectionTitle}>Unit details</Text>
          <Text style={styles.sectionHint}>Name, symbol and conversion setup</Text>
        </View>
      </View>
      <View style={styles.formCard}>
        <FormField
          editable={canWrite}
          error={errors.name}
          label="Unit name *"
          onChangeText={(value) => update('name', value)}
          placeholder="e.g. Kilogram"
          value={values.name}
        />
        <FormField
          autoCapitalize="none"
          editable={canWrite}
          error={errors.symbol}
          label="Unit symbol *"
          maxLength={10}
          onChangeText={(value) => update('symbol', value)}
          placeholder="e.g. kg"
          value={values.symbol}
        />

        {values.unitType === 'derived' ? (
          <>
            <BaseUnitField
              disabled={!canWrite}
              error={errors.baseUnitId}
              onChange={(value) => update('baseUnitId', value)}
              options={baseOptions}
              value={values.baseUnitId}
            />
            <FormField
              editable={canWrite}
              error={errors.conversionFactor}
              keyboardType="decimal-pad"
              label="Conversion factor *"
              onChangeText={(value) => update('conversionFactor', value.replace(/[^0-9.]/g, ''))}
              placeholder="e.g. 0.001"
              value={values.conversionFactor}
            />
            <View style={styles.exampleCard}>
              <Text style={styles.exampleTitle}>Conversion example</Text>
              <Text style={styles.exampleText}>
                {selectedBase && Number(values.conversionFactor) > 0
                  ? `1 ${values.symbol.trim() || 'derived unit'} = ${values.conversionFactor} ${selectedBase.symbol}`
                  : 'Choose a base unit and enter the factor represented by one derived unit.'}
              </Text>
            </View>
          </>
        ) : null}

        <FormField
          editable={canWrite}
          label="Description (optional)"
          multiline
          numberOfLines={3}
          onChangeText={(value) => update('description', value)}
          placeholder="Explain where this measurement is used"
          style={styles.descriptionInput}
          value={values.description}
        />
        <View style={styles.switchRow}>
          <View style={styles.flex}>
            <Text style={styles.switchTitle}>Active unit</Text>
            <Text style={styles.switchText}>Available when creating and editing products</Text>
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
            label={recordId ? 'Save unit changes' : 'Create unit'}
            loading={saving}
            onPress={() => void save()}
          />
          <Text style={styles.saveHint}>
            Saved offline first - sync starts automatically when online
          </Text>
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
    typeRow: { flexDirection: 'row', gap: 10 },
    typeCard: {
      minHeight: 145,
      flex: 1,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    typeCardSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    typeCheck: {
      width: 24,
      height: 24,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      backgroundColor: colors.surface,
    },
    typeCheckSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
    typeTitle: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: 12 },
    typeTitleSelected: { color: colors.primary },
    typeText: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, marginTop: 5 },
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
    fieldError: { borderColor: colors.danger },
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
    errorText: { color: colors.danger, fontSize: 10, marginTop: 5 },
    exampleCard: {
      marginTop: -4,
      marginBottom: 16,
      padding: 13,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
    },
    exampleTitle: { color: colors.primary, fontSize: 11, fontWeight: '900' },
    exampleText: { color: colors.inkMuted, fontSize: 11, lineHeight: 17, marginTop: 4 },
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
