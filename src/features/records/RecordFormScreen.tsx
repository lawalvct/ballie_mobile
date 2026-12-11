import { useNetInfo } from '@react-native-community/netinfo';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertCircle,
  Building2,
  ChevronDown,
  ChevronUp,
  FileText,
  MapPin,
  NotebookPen,
  RefreshCw,
  UserRound,
  UsersRound,
  WifiOff,
} from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { getApiErrorMessage } from '@/api/client';
import { cacheAndSharePdf, requestCustomerStatement } from '@/api/document-exports';
import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AmountField } from '@/components/ui/AmountField';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { DateField } from '@/components/ui/DateField';
import { FormField } from '@/components/ui/FormField';
import { Screen } from '@/components/ui/Screen';
import { getRecord, saveOfflineRecord, type LocalRecord } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { canCreateMobileParty } from '@/features/documents/invoice-permissions';
import { isRecordKind, recordConfigs, type RecordKind } from '@/features/records/record-config';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { localDateOf } from '@/utils/calendar-date';

type LoadState = 'ready' | 'loading' | 'not-found' | 'error';
type PartyKind = 'customers' | 'vendors';
type PartyType = 'individual' | 'business';
type PartyStatus = 'active' | 'inactive';

function routeValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function partyTypeOf(value: unknown): PartyType {
  return String(value ?? '').toLocaleLowerCase() === 'business' ? 'business' : 'individual';
}

function partyStatusOf(value: unknown): PartyStatus {
  return String(value ?? '').toLocaleLowerCase() === 'inactive' ? 'inactive' : 'active';
}

function clean(value: string | undefined): string | null {
  return value?.trim() || null;
}

export function RecordFormScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ kind: string; syncUuid?: string | string[] }>();
  const kind: RecordKind = isRecordKind(params.kind ?? '')
    ? (params.kind as RecordKind)
    : 'customers';
  const config = recordConfigs[kind];
  const recordId = routeValue(params.syncUuid);
  const partyKind: PartyKind | null = kind === 'customers' || kind === 'vendors' ? kind : null;
  const isParty = partyKind !== null;
  const partyTypeKey = partyKind === 'vendors' ? 'vendor_type' : 'customer_type';
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const network = useNetInfo();
  const [record, setRecord] = useState<LocalRecord | null>(null);
  const [values, setValues] = useState<Record<string, string>>((): Record<string, string> =>
    isParty ? { [partyTypeKey]: 'individual', status: 'active' } : {},
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loadState, setLoadState] = useState<LoadState>(recordId ? 'loading' : 'ready');
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [statementFrom, setStatementFrom] = useState(() => `${new Date().getFullYear()}-01-01`);
  const [statementTo, setStatementTo] = useState(() => localDateOf());
  const scopeKey = session ? sessionScopeKey(session) : null;
  const canWrite = partyKind
    ? canCreateMobileParty(
        {
          sessionRole: session?.user.role,
          bootstrapRole: bootstrap?.user.role,
          permissions: bootstrap?.permissions,
          pushableTables: bootstrap?.sync.pushable_tables,
        },
        partyKind,
      )
    : bootstrap?.sync.pushable_tables.includes(config.table) === true;
  const partyType = partyTypeOf(values[partyTypeKey]);
  const partyStatus = partyStatusOf(values.status);
  const statementOffline = network.isConnected === false || network.isInternetReachable === false;

  useEffect(() => {
    let active = true;

    if (!recordId) {
      return () => {
        active = false;
      };
    }

    void (async () => {
      await Promise.resolve();
      if (!active) return;

      if (!scopeKey) {
        setRecord(null);
        setLoadError('Your company session is not available on this device.');
        setLoadState('error');
        return;
      }

      setLoadState('loading');
      setLoadError('');
      try {
        const found = await getRecord(scopeKey, config.table, recordId);
        if (!active) return;
        setRecord(found);
        if (!found) {
          setLoadState('not-found');
          return;
        }

        const loaded = Object.fromEntries(
          config.fields.map((field) => [field.key, String(found.data[field.key] ?? '')]),
        );
        if (isParty) {
          loaded[partyTypeKey] = partyTypeOf(
            found.data[partyTypeKey] ?? (found.data.company_name ? 'business' : 'individual'),
          );
          loaded.status = String(found.data.status ?? 'active');
        }
        setValues(loaded);
        setErrors({});
        setNotesExpanded(Boolean(String(found.data.notes ?? '').trim()));
        setLoadState('ready');
      } catch (error: unknown) {
        if (!active) return;
        setRecord(null);
        setLoadError(
          error instanceof Error ? error.message : 'The saved record could not be read.',
        );
        setLoadState('error');
      }
    })();

    return () => {
      active = false;
    };
  }, [config.fields, config.table, isParty, loadAttempt, partyTypeKey, recordId, scopeKey]);

  const title = useMemo(() => {
    if (!recordId) return `New ${config.singular}`;
    return `${canWrite ? 'Edit' : 'View'} ${config.singular}`;
  }, [canWrite, config.singular, recordId]);

  const displayName = useMemo(() => {
    if (!isParty) return config.title;
    if (partyType === 'business') return values.company_name?.trim() || `New ${config.singular}`;
    return (
      [values.first_name, values.last_name].filter((value) => value?.trim()).join(' ') ||
      `New ${config.singular}`
    );
  }, [
    config.singular,
    config.title,
    isParty,
    partyType,
    values.company_name,
    values.first_name,
    values.last_name,
  ]);

  const updateValue = (key: string, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => (current[key] ? { ...current, [key]: '' } : current));
  };

  const choosePartyType = (value: PartyType) => {
    updateValue(partyTypeKey, value);
    setErrors((current) => ({
      ...current,
      company_name: '',
      first_name: '',
      last_name: '',
    }));
  };

  const save = async () => {
    if (!scopeKey || !canWrite || loadState !== 'ready') return;

    const nextErrors: Record<string, string> = {};
    if (isParty) {
      if (partyType === 'business') {
        if (!values.company_name?.trim()) nextErrors.company_name = 'Company name is required.';
      } else {
        if (!values.first_name?.trim()) nextErrors.first_name = 'First name is required.';
      }
      const email = values.email?.trim();
      if (!email) {
        nextErrors.email = 'Email is required.';
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        nextErrors.email = 'Enter a valid email address.';
      }
    } else {
      config.fields.forEach((field) => {
        if (field.required && !values[field.key]?.trim()) {
          nextErrors[field.key] = `${field.label} is required.`;
        }
      });
    }

    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }

    const numeric = new Set(['sales_rate', 'purchase_rate', 'mrp']);
    const payload = Object.fromEntries(
      Object.entries(values).map(([key, value]) => [
        key,
        numeric.has(key) && value !== '' ? Number(value) : clean(value),
      ]),
    );

    if (partyKind) {
      Object.assign(payload, {
        [partyTypeKey]: partyType,
        first_name: partyType === 'individual' ? clean(values.first_name) : null,
        last_name: partyType === 'individual' ? clean(values.last_name) : null,
        company_name: partyType === 'business' ? clean(values.company_name) : null,
        status: partyStatus,
      });
    }
    if (kind === 'products') {
      Object.assign(payload, { is_active: true, is_saleable: true, is_purchasable: true });
    }
    if (kind === 'units' || kind === 'product_categories') {
      Object.assign(payload, { is_active: true });
    }

    setSaving(true);
    try {
      await saveOfflineRecord({
        scopeKey,
        table: config.table,
        data: payload,
        syncUuid: record?.syncUuid,
        serverVersion: record?.serverVersion,
        action: record ? 'update' : 'create',
      });
      router.back();
      void sync();
    } catch {
      Alert.alert('Could not save', 'Your changes were not stored. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const shareStatement = async () => {
    if (!session || !scopeKey || !record || kind !== 'customers') return;
    if (statementOffline) {
      Alert.alert(
        'Internet required',
        'Reconnect to create an up-to-date customer statement from the server.',
      );
      return;
    }
    if (statementFrom > statementTo) {
      Alert.alert('Check statement dates', 'Ensure the end date is not before the start date.');
      return;
    }
    setExporting(true);
    try {
      const document = await requestCustomerStatement({
        tenantSlug: session.tenant.slug,
        scopeKey,
        customerSyncUuid: record.syncUuid,
        fromDate: statementFrom,
        toDate: statementTo,
      });
      await cacheAndSharePdf(document);
    } catch (error) {
      Alert.alert('Could not share statement', getApiErrorMessage(error));
    } finally {
      setExporting(false);
    }
  };

  const header = (
    <AppHeader
      back
      title={title}
      subtitle={
        isParty ? 'Offline-ready relationship profile' : 'Saved securely on this device first'
      }
      action={record ? <SyncStatusBadge status={record.syncStatus} /> : undefined}
    />
  );

  if (recordId && loadState === 'loading') {
    return (
      <Screen contentContainerStyle={styles.content}>
        {header}
        <View accessibilityLiveRegion="polite" style={styles.stateCard}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.stateTitle}>Opening {config.singular}</Text>
          <Text style={styles.stateText}>Reading the saved profile from this device.</Text>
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
            <AlertCircle size={25} color={missing ? colors.primary : colors.danger} />
          </View>
          <Text style={styles.stateTitle}>
            {missing ? `${config.singular} not found` : `${config.title} could not be opened`}
          </Text>
          <Text style={styles.stateText}>
            {missing
              ? 'This record may have been removed during a recent sync.'
              : loadError || 'The saved record could not be read.'}
          </Text>
          {!missing ? (
            <Button
              label="Try again"
              onPress={() => setLoadAttempt((attempt) => attempt + 1)}
              style={styles.stateButton}
            />
          ) : null}
          <Button
            label={`Back to ${config.title}`}
            variant="secondary"
            onPress={() => router.back()}
            style={styles.stateButton}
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
            You can view this record, but your current role cannot change it.
          </Text>
        </View>
      ) : null}

      {isParty ? (
        <>
          <View
            accessible
            accessibilityLabel={`${displayName}, ${partyType} ${config.singular}, ${partyStatus}`}
            style={styles.profileSummary}
          >
            <View
              style={[
                styles.profileAvatar,
                partyType === 'business' && styles.profileAvatarBusiness,
              ]}
            >
              {partyType === 'business' ? (
                <Building2 size={25} color={colors.orange} />
              ) : (
                <UserRound size={25} color={colors.primary} />
              )}
            </View>
            <View style={styles.flex}>
              <Text numberOfLines={1} style={styles.profileName}>
                {displayName}
              </Text>
              <Text style={styles.profileMeta}>
                {partyType === 'business' ? 'Business' : 'Individual'} {config.singular}
              </Text>
            </View>
            <View
              style={[styles.statusBadge, partyStatus === 'inactive' && styles.statusBadgeInactive]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  partyStatus === 'inactive' && styles.statusBadgeTextInactive,
                ]}
              >
                {partyStatus.toLocaleUpperCase()}
              </Text>
            </View>
          </View>

          <View style={styles.sectionHeading}>
            <View style={styles.sectionIcon}>
              <UsersRound size={18} color={colors.primary} />
            </View>
            <View style={styles.flex}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                Profile
              </Text>
              <Text style={styles.sectionHint}>Name, relationship type and status</Text>
            </View>
          </View>
          <View style={styles.formCard}>
            <Text style={styles.selectorLabel}>Relationship type</Text>
            <View style={styles.segments}>
              {(['individual', 'business'] as PartyType[]).map((value) => {
                const selected = partyType === value;
                return (
                  <Pressable
                    key={value}
                    accessibilityLabel={`${value} ${config.singular}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected, disabled: !canWrite }}
                    disabled={!canWrite}
                    onPress={() => choosePartyType(value)}
                    style={({ pressed }) => [
                      styles.segment,
                      selected && styles.segmentSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    {value === 'business' ? (
                      <Building2 size={17} color={selected ? colors.white : colors.inkMuted} />
                    ) : (
                      <UserRound size={17} color={selected ? colors.white : colors.inkMuted} />
                    )}
                    <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>
                      {value === 'business' ? 'Business' : 'Individual'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {partyType === 'business' ? (
              <FormField
                label="Company name *"
                value={values.company_name ?? ''}
                onChangeText={(value) => updateValue('company_name', value)}
                placeholder="Registered or trading name"
                error={errors.company_name}
                editable={canWrite}
              />
            ) : (
              <>
                <FormField
                  label="First name *"
                  value={values.first_name ?? ''}
                  onChangeText={(value) => updateValue('first_name', value)}
                  placeholder="First name"
                  error={errors.first_name}
                  editable={canWrite}
                />
                <FormField
                  label="Last name (optional)"
                  value={values.last_name ?? ''}
                  onChangeText={(value) => updateValue('last_name', value)}
                  placeholder="Last name"
                  error={errors.last_name}
                  editable={canWrite}
                />
              </>
            )}

            <Text style={styles.selectorLabel}>Status</Text>
            <View style={[styles.segments, styles.lastSegments]}>
              {(['active', 'inactive'] as PartyStatus[]).map((value) => {
                const selected = partyStatus === value;
                return (
                  <Pressable
                    key={value}
                    accessibilityLabel={`${value} ${config.singular}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected, disabled: !canWrite }}
                    disabled={!canWrite}
                    onPress={() => updateValue('status', value)}
                    style={({ pressed }) => [
                      styles.segment,
                      selected && styles.segmentSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View
                      style={[
                        styles.statusDot,
                        value === 'inactive' && styles.statusDotInactive,
                        selected && styles.statusDotSelected,
                      ]}
                    />
                    <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>
                      {value === 'active' ? 'Active' : 'Inactive'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.sectionHeading}>
            <View style={[styles.sectionIcon, styles.contactIcon]}>
              <UserRound size={18} color={colors.secondary} />
            </View>
            <View style={styles.flex}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                Contact
              </Text>
              <Text style={styles.sectionHint}>How to reach this {config.singular}</Text>
            </View>
          </View>
          <View style={styles.formCard}>
            <FormField
              label="Email *"
              value={values.email ?? ''}
              onChangeText={(value) => updateValue('email', value)}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="name@example.com"
              error={errors.email}
              editable={canWrite}
            />
            <FormField
              label="Phone"
              value={values.phone ?? ''}
              onChangeText={(value) => updateValue('phone', value)}
              keyboardType="phone-pad"
              placeholder="Phone number"
              error={errors.phone}
              editable={canWrite}
            />
          </View>

          <View style={styles.sectionHeading}>
            <View style={[styles.sectionIcon, styles.addressIcon]}>
              <MapPin size={18} color={colors.orange} />
            </View>
            <View style={styles.flex}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                Address
              </Text>
              <Text style={styles.sectionHint}>Optional billing and contact location</Text>
            </View>
          </View>
          <View style={styles.formCard}>
            <FormField
              label="Street address"
              value={values.address_line1 ?? ''}
              onChangeText={(value) => updateValue('address_line1', value)}
              placeholder="Street and building"
              editable={canWrite}
            />
            <FormField
              label="City"
              value={values.city ?? ''}
              onChangeText={(value) => updateValue('city', value)}
              placeholder="City"
              editable={canWrite}
            />
          </View>

          <Pressable
            accessibilityLabel="Notes section"
            accessibilityRole="button"
            accessibilityState={{ expanded: notesExpanded }}
            onPress={() => setNotesExpanded((expanded) => !expanded)}
            style={({ pressed }) => [styles.notesToggle, pressed && styles.pressed]}
          >
            <View style={[styles.sectionIcon, styles.notesIcon]}>
              <NotebookPen size={18} color={colors.pink} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.sectionTitle}>Notes</Text>
              <Text numberOfLines={1} style={styles.sectionHint}>
                {values.notes?.trim()
                  ? 'Private relationship notes added'
                  : 'Optional internal notes'}
              </Text>
            </View>
            {notesExpanded ? (
              <ChevronUp size={18} color={colors.primary} />
            ) : (
              <ChevronDown size={18} color={colors.inkMuted} />
            )}
          </Pressable>
          {notesExpanded ? (
            <View style={styles.notesCard}>
              <FormField
                label="Internal notes"
                value={values.notes ?? ''}
                onChangeText={(value) => updateValue('notes', value)}
                multiline
                numberOfLines={3}
                placeholder={`Add context about this ${config.singular}`}
                editable={canWrite}
              />
            </View>
          ) : null}
        </>
      ) : (
        <View style={styles.genericCard}>
          {config.fields.map((field) =>
            field.monetary ? (
              <AmountField
                key={field.key}
                label={field.label}
                value={values[field.key] ?? ''}
                onChangeText={(value) => updateValue(field.key, value)}
                placeholder={field.placeholder}
                error={errors[field.key]}
                editable={canWrite}
              />
            ) : (
              <FormField
                key={field.key}
                label={field.label}
                value={values[field.key] ?? ''}
                onChangeText={(value) => updateValue(field.key, value)}
                keyboardType={field.keyboard}
                multiline={field.multiline}
                placeholder={field.placeholder}
                autoCapitalize={field.keyboard === 'email-address' ? 'none' : 'sentences'}
                error={errors[field.key]}
                editable={canWrite}
              />
            ),
          )}
        </View>
      )}

      {canWrite ? (
        <Button
          label={record ? 'Save changes' : `Add ${config.singular}`}
          loading={saving}
          onPress={() => void save()}
          style={styles.saveButton}
        />
      ) : null}

      {kind === 'customers' && record ? (
        <View style={styles.statementCard}>
          <View style={styles.statementHeader}>
            <View style={styles.statementIcon}>
              <FileText size={20} color={colors.primary} />
            </View>
            <View style={styles.flex}>
              <Text accessibilityRole="header" style={styles.statementTitle}>
                Customer statement
              </Text>
              <Text style={styles.statementText}>Official account history as a shareable PDF</Text>
            </View>
            <View style={[styles.statementBadge, statementOffline && styles.statementBadgeOffline]}>
              {statementOffline ? <WifiOff size={11} color={colors.danger} /> : null}
              <Text
                style={[
                  styles.statementBadgeText,
                  statementOffline && styles.statementBadgeTextOffline,
                ]}
              >
                {statementOffline ? 'OFFLINE' : 'ONLINE'}
              </Text>
            </View>
          </View>

          {record.syncStatus === 'synced' ? (
            <>
              <Text style={styles.statementHelp}>
                Choose a period. The latest posted transactions are requested securely from the
                server.
              </Text>
              <View style={styles.statementDates}>
                <View style={styles.dateColumn}>
                  <DateField
                    clearable={false}
                    label="From"
                    value={statementFrom}
                    onChange={setStatementFrom}
                    maximumDate={statementTo}
                  />
                </View>
                <View style={styles.dateColumn}>
                  <DateField
                    clearable={false}
                    label="To"
                    value={statementTo}
                    onChange={setStatementTo}
                    minimumDate={statementFrom}
                  />
                </View>
              </View>
              {statementOffline ? (
                <View style={styles.statementOfflineNotice}>
                  <WifiOff size={16} color={colors.danger} />
                  <Text style={styles.statementOfflineText}>
                    Reconnect to create an up-to-date statement.
                  </Text>
                </View>
              ) : null}
              <Button
                disabled={statementOffline}
                label="Create & share PDF"
                variant="secondary"
                loading={exporting}
                onPress={() => void shareStatement()}
                style={styles.statementButton}
              />
            </>
          ) : (
            <View style={styles.statementUnavailable}>
              <RefreshCw size={17} color={colors.warningInk} />
              <Text style={styles.statementUnavailableText}>
                The official statement becomes available after this customer finishes syncing.
              </Text>
            </View>
          )}
        </View>
      ) : null}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingBottom: 52 },
    flex: { flex: 1, minWidth: 0 },
    pressed: { opacity: 0.8, transform: [{ scale: 0.985 }] },
    notice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      marginTop: 8,
      padding: 12,
      borderRadius: radius.md,
      backgroundColor: colors.warningSoft,
    },
    noticeText: { flex: 1, color: colors.warningInk, fontSize: 11, lineHeight: 17 },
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
      backgroundColor: colors.primarySoft,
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
    profileSummary: {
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
    profileAvatar: {
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 16,
      backgroundColor: colors.primarySoft,
    },
    profileAvatarBusiness: { backgroundColor: colors.orangeSoft },
    profileName: { color: colors.ink, fontSize: 15, fontWeight: '900' },
    profileMeta: { color: colors.inkMuted, fontSize: 10, marginTop: 4 },
    statusBadge: {
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.secondarySoft,
    },
    statusBadgeInactive: { backgroundColor: colors.dangerSoft },
    statusBadgeText: { color: colors.secondary, fontSize: 7, fontWeight: '900' },
    statusBadgeTextInactive: { color: colors.danger },
    sectionHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 22,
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
    contactIcon: { backgroundColor: colors.secondarySoft },
    addressIcon: { backgroundColor: colors.orangeSoft },
    notesIcon: { backgroundColor: colors.pinkSoft },
    sectionTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
    sectionHint: { color: colors.inkMuted, fontSize: 9, lineHeight: 13, marginTop: 2 },
    formCard: {
      padding: 16,
      paddingBottom: 2,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    genericCard: {
      marginTop: 12,
      padding: 18,
      paddingBottom: 2,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    selectorLabel: { color: colors.ink, fontSize: 12, fontWeight: '800', marginBottom: 8 },
    segments: { flexDirection: 'row', gap: 8, marginBottom: 17 },
    lastSegments: { marginBottom: 14 },
    segment: {
      flex: 1,
      minHeight: 46,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      paddingHorizontal: 10,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.canvas,
    },
    segmentSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
    segmentText: { color: colors.inkMuted, fontSize: 11, fontWeight: '800' },
    segmentTextSelected: { color: colors.white },
    statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.secondary },
    statusDotInactive: { backgroundColor: colors.danger },
    statusDotSelected: { backgroundColor: colors.white },
    notesToggle: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 22,
      paddingHorizontal: 13,
      paddingVertical: 10,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    notesCard: {
      marginTop: 8,
      padding: 16,
      paddingBottom: 2,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    saveButton: { marginTop: 20 },
    statementCard: {
      marginTop: 20,
      padding: 16,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    statementHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    statementIcon: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
    },
    statementTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
    statementText: { color: colors.inkMuted, fontSize: 9, lineHeight: 13, marginTop: 2 },
    statementBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.secondarySoft,
    },
    statementBadgeOffline: { backgroundColor: colors.dangerSoft },
    statementBadgeText: { color: colors.secondary, fontSize: 7, fontWeight: '900' },
    statementBadgeTextOffline: { color: colors.danger },
    statementHelp: { color: colors.inkMuted, fontSize: 10, lineHeight: 16, marginTop: 13 },
    statementDates: { flexDirection: 'row', gap: 9, marginTop: 14 },
    dateColumn: { flex: 1, minWidth: 0 },
    statementOfflineNotice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 12,
      padding: 10,
      borderRadius: radius.sm,
      backgroundColor: colors.dangerSoft,
    },
    statementOfflineText: { flex: 1, color: colors.danger, fontSize: 9, lineHeight: 14 },
    statementButton: { marginTop: 15 },
    statementUnavailable: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      marginTop: 14,
      padding: 11,
      borderRadius: radius.sm,
      backgroundColor: colors.warningSoft,
    },
    statementUnavailableText: { flex: 1, color: colors.warningInk, fontSize: 10, lineHeight: 15 },
  });
