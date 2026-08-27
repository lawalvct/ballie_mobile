import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '@/components/ui/AppHeader';
import { AmountField } from '@/components/ui/AmountField';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { Screen } from '@/components/ui/Screen';
import { getRecord, saveOfflineRecord, type LocalRecord } from '@/database/repository';
import { cacheAndSharePdf, requestCustomerStatement } from '@/api/document-exports';
import { getApiErrorMessage } from '@/api/client';
import { sessionScopeKey } from '@/database/scope';
import { entityConfigs, isEntityKind, type EntityKind } from '@/features/entities/entity-config';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

export function EntityFormScreen() {
  const { styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ kind: string; syncUuid?: string }>();
  const kind: EntityKind = isEntityKind(params.kind ?? '') ? params.kind as EntityKind : 'customers';
  const config = entityConfigs[kind];
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const [record, setRecord] = useState<LocalRecord | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [statementFrom, setStatementFrom] = useState(() => `${new Date().getFullYear()}-01-01`);
  const [statementTo, setStatementTo] = useState(() => new Date().toISOString().slice(0, 10));
  const scopeKey = session ? sessionScopeKey(session) : null;
  const canWrite = bootstrap?.sync.pushable_tables.includes(config.table) === true;

  useEffect(() => {
    if (!scopeKey || !params.syncUuid) return;
    void getRecord(scopeKey, config.table, params.syncUuid).then((found) => {
      setRecord(found);
      if (!found) return;
      setValues(Object.fromEntries(config.fields.map((field) => [field.key, String(found.data[field.key] ?? '')])));
    });
  }, [config.fields, config.table, params.syncUuid, scopeKey]);

  const title = useMemo(() => `${params.syncUuid ? 'Edit' : 'New'} ${config.singular}`, [config.singular, params.syncUuid]);

  const save = async () => {
    if (!scopeKey || !canWrite) return;
    const nextErrors = Object.fromEntries(config.fields.filter((field) => field.required && !values[field.key]?.trim()).map((field) => [field.key, `${field.label} is required.`]));
    if (Object.keys(nextErrors).length) { setErrors(nextErrors); return; }
    const numeric = new Set(['sales_rate', 'purchase_rate', 'mrp']);
    const payload = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, numeric.has(key) && value !== '' ? Number(value) : value.trim() || null]));
    if (kind === 'customers') Object.assign(payload, { customer_type: values.company_name ? 'business' : 'individual', status: 'active' });
    if (kind === 'vendors') Object.assign(payload, { vendor_type: values.company_name ? 'business' : 'individual', status: 'active' });
    if (kind === 'products') Object.assign(payload, { is_active: true, is_saleable: true, is_purchasable: true });
    if (kind === 'units' || kind === 'product_categories') Object.assign(payload, { is_active: true });
    setSaving(true);
    try {
      await saveOfflineRecord({ scopeKey, table: config.table, data: payload, syncUuid: record?.syncUuid, serverVersion: record?.serverVersion, action: record ? 'update' : 'create' });
      router.back();
      void sync();
    } catch {
      Alert.alert('Could not save', 'Your changes were not stored. Please try again.');
    } finally { setSaving(false); }
  };

  const shareStatement = async () => {
    if (!session || !scopeKey || !record || kind !== 'customers') return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(statementFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(statementTo) || statementFrom > statementTo) {
      Alert.alert('Check statement dates', 'Use YYYY-MM-DD and ensure the end date is not before the start date.'); return;
    }
    setExporting(true);
    try {
      const document = await requestCustomerStatement({ tenantSlug: session.tenant.slug, scopeKey, customerSyncUuid: record.syncUuid, fromDate: statementFrom, toDate: statementTo });
      await cacheAndSharePdf(document);
    } catch (error) { Alert.alert('Could not share statement', getApiErrorMessage(error)); }
    finally { setExporting(false); }
  };

  return (
    <Screen contentContainerStyle={styles.content}>
      <AppHeader back title={title} subtitle="Saved securely on this device first" />
      {!canWrite ? <View style={styles.notice}><Text style={styles.noticeText}>You can view this record, but your current role cannot change it.</Text></View> : null}
      <View style={styles.card}>
        {config.fields.map((field) => field.monetary ? (
          <AmountField
            key={field.key} label={field.label} value={values[field.key] ?? ''}
            onChangeText={(value) => { setValues((current) => ({ ...current, [field.key]: value })); setErrors((current) => ({ ...current, [field.key]: '' })); }}
            placeholder={field.placeholder} error={errors[field.key]} editable={canWrite}
          />
        ) : (
          <FormField
            key={field.key} label={field.label} value={values[field.key] ?? ''}
            onChangeText={(value) => { setValues((current) => ({ ...current, [field.key]: value })); setErrors((current) => ({ ...current, [field.key]: '' })); }}
            keyboardType={field.keyboard} multiline={field.multiline} placeholder={field.placeholder}
            autoCapitalize={field.keyboard === 'email-address' ? 'none' : 'sentences'} error={errors[field.key]}
            editable={canWrite}
          />
        ))}
      </View>
      {canWrite ? <Button label={record ? 'Save changes' : `Add ${config.singular}`} loading={saving} onPress={() => void save()} /> : null}
      {kind === 'customers' && record?.syncStatus === 'synced' ? <View style={styles.statement}><Text style={styles.statementTitle}>Customer statement</Text><Text style={styles.statementText}>Generate an official server snapshot and share the PDF. Internet is required.</Text><View style={styles.statementDates}><FormField label="From" value={statementFrom} onChangeText={setStatementFrom} placeholder="YYYY-MM-DD" style={styles.dateField} /><FormField label="To" value={statementTo} onChangeText={setStatementTo} placeholder="YYYY-MM-DD" style={styles.dateField} /></View><Button label="Share statement PDF" variant="secondary" loading={exporting} onPress={() => void shareStatement()} /></View> : null}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  content: { paddingBottom: 48 }, card: { marginVertical: 12, padding: 18, borderRadius: radius.lg, backgroundColor: colors.surface },
  notice: { marginTop: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.warningSoft },
  noticeText: { color: colors.warningInk, fontSize: 12, lineHeight: 18 }, statement: { padding: 16, marginTop: 14, borderRadius: radius.lg, backgroundColor: colors.surface }, statementTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' }, statementText: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 4 }, statementDates: { flexDirection: 'row', gap: 10, marginTop: 12 }, dateField: { minWidth: 0 },
});
