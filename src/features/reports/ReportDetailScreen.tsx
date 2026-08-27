import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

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
} from '@/features/documents/offline-invoice-pdf';
import { FinancialReportView } from '@/features/reports/FinancialReportView';
import {
  defaultFinancialReportDates,
  financialReportDateMode,
  financialReportPdfFileName,
  financialReportQuery,
  financialReportSnapshotKey,
  validateFinancialReportDates,
  type FinancialReportDateSelection,
} from '@/features/reports/financial-report-filters';
import { isFinancialReportKey } from '@/features/reports/financial-report-model';
import { downloadFinancialReportPdf } from '@/features/reports/financial-report-pdf';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

function display(value: unknown): string {
  if (value == null) return '—';
  if (typeof value === 'number') return value.toLocaleString();
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string') return value;
  const json = JSON.stringify(value);
  return json.length > 350 ? `${json.slice(0, 347)}…` : json;
}

export function ReportDetailScreen() {
  const { styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ key: string | string[] }>();
  const key = Array.isArray(params.key) ? (params.key[0] ?? '') : (params.key ?? '');
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';
  const financial = isFinancialReportKey(key);
  const initialDates = useMemo(() => defaultFinancialReportDates(), []);
  const [draftDates, setDraftDates] = useState<FinancialReportDateSelection>(initialDates);
  const [appliedDates, setAppliedDates] = useState<FinancialReportDateSelection>(initialDates);
  const appliedQuery = useMemo(
    () => (financial ? financialReportQuery(key, appliedDates) : {}),
    [appliedDates, financial, key],
  );
  const snapshotMetaKey = useMemo(
    () => financialReportSnapshotKey(key, appliedQuery),
    [appliedQuery, key],
  );
  const [entry, setEntry] = useState<ReportManifestEntry | null>(null);
  const [snapshot, setSnapshot] = useState<ReportSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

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

        if (!resolvedEntry) {
          setError('This report is not available for your role.');
          return;
        }

        try {
          const fresh = await fetchReport(session.tenant.slug, resolvedEntry, appliedQuery);
          await saveMeta(scopeKey, snapshotMetaKey, fresh);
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
  }, [appliedQuery, key, retry, scopeKey, session, snapshotMetaKey]);

  const refresh = async () => {
    if (!scopeKey || !session || !entry) return;
    setLoading(true);
    setError(null);
    try {
      const fresh = await fetchReport(session.tenant.slug, entry, appliedQuery);
      setSnapshot(fresh);
      await saveMeta(scopeKey, snapshotMetaKey, fresh);
    } catch (loadError) {
      const message = getApiErrorMessage(loadError);
      setError(snapshot ? `${message} Showing the saved snapshot.` : message);
    } finally {
      setLoading(false);
    }
  };

  const selectedDatesAreApplied = (selection: FinancialReportDateSelection) => {
    const selected = financialReportQuery(key, selection);
    return JSON.stringify(selected) === JSON.stringify(appliedQuery);
  };

  const applyDates = () => {
    const message = validateFinancialReportDates(key, draftDates);
    if (message) {
      Alert.alert('Check the dates', message);
      return;
    }

    if (selectedDatesAreApplied(draftDates)) {
      void refresh();
      return;
    }
    setAppliedDates({ ...draftDates });
  };

  const downloadPdf = async () => {
    if (!financial || !session || !entry || downloadingPdf) return;
    const message = validateFinancialReportDates(key, draftDates);
    if (message) {
      Alert.alert('Check the dates', message);
      return;
    }

    const selectedDates = { ...draftDates };
    const params = financialReportQuery(key, selectedDates);
    if (!selectedDatesAreApplied(selectedDates)) setAppliedDates(selectedDates);

    let temporaryUri: string | null = null;
    setDownloadingPdf(true);
    try {
      const pdf = await downloadFinancialReportPdf({
        tenantSlug: session.tenant.slug,
        entry,
        params,
        fileName: financialReportPdfFileName(key, selectedDates),
        tokenType: session.tokenType,
        token: session.token,
      });
      temporaryUri = pdf.uri;
      const result = await saveOfflineInvoicePdf(pdf);
      if (result.status === 'saved') {
        Alert.alert('Report saved', 'The PDF was saved to the folder you selected.');
      } else if (result.status === 'shared') {
        Alert.alert('Report ready', 'The PDF is ready in the selected app.');
      }
    } catch (downloadError) {
      Alert.alert('Could not download PDF', getApiErrorMessage(downloadError));
    } finally {
      if (temporaryUri) {
        await cleanupOfflineInvoicePdfCacheUri(temporaryUri).catch(() => false);
      }
      setDownloadingPdf(false);
    }
  };

  const rows: [string, unknown][] =
    snapshot?.data && typeof snapshot.data === 'object'
      ? Object.entries(snapshot.data as Record<string, unknown>)
      : [['result', snapshot?.data]];

  return (
    <Screen>
      <AppHeader
        back
        title={entry?.description ?? 'Report'}
        subtitle={
          snapshot
            ? `Snapshot ${new Date(snapshot.cachedAt).toLocaleString()}`
            : loading
              ? 'Loading latest report'
              : 'Not cached'
        }
      />
      <View style={styles.notice}>
        <Text style={styles.noticeText}>
          This is a read-only snapshot. Always refresh before making a financial decision.
        </Text>
      </View>
      {financial ? (
        <View style={styles.filterCard}>
          <Text style={styles.filterTitle}>
            {financialReportDateMode(key) === 'as-of' ? 'Report date' : 'Report period'}
          </Text>
          <Text style={styles.filterHint}>
            {financialReportDateMode(key) === 'as-of'
              ? 'Show balances at the end of the selected date.'
              : 'Include posted activity within the selected dates.'}
          </Text>
          {financialReportDateMode(key) === 'as-of' ? (
            <View style={styles.singleDate}>
              <DateField
                label="As of"
                title="Financial position date"
                value={draftDates.asOfDate}
                onChange={(asOfDate) => setDraftDates((dates) => ({ ...dates, asOfDate }))}
                clearable={false}
                maximumDate={initialDates.toDate}
              />
            </View>
          ) : (
            <View style={styles.dateRow}>
              <DateField
                label="From"
                title="Report start date"
                value={draftDates.fromDate}
                onChange={(fromDate) => setDraftDates((dates) => ({ ...dates, fromDate }))}
                clearable={false}
                maximumDate={draftDates.toDate || initialDates.toDate}
              />
              <DateField
                label="To"
                title="Report end date"
                value={draftDates.toDate}
                onChange={(toDate) => setDraftDates((dates) => ({ ...dates, toDate }))}
                clearable={false}
                minimumDate={draftDates.fromDate || undefined}
                maximumDate={initialDates.toDate}
              />
            </View>
          )}
          <View style={styles.filterActions}>
            <Button
              label={financialReportDateMode(key) === 'as-of' ? 'Apply date' : 'Apply dates'}
              variant="secondary"
              disabled={loading || downloadingPdf}
              onPress={applyDates}
              style={styles.filterAction}
            />
            <Button
              label={downloadingPdf ? 'Preparing PDF...' : 'Download PDF'}
              loading={downloadingPdf}
              disabled={!entry || loading}
              onPress={() => void downloadPdf()}
              style={styles.filterAction}
            />
          </View>
        </View>
      ) : null}
      {error ? (
        <View style={styles.error}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
      {snapshot && isFinancialReportKey(key) ? (
        <FinancialReportView reportKey={key} data={snapshot.data} currency={currency} />
      ) : snapshot ? (
        rows.map(([label, value]) => (
          <View key={label} style={styles.row}>
            <Text style={styles.label}>{label.replaceAll('_', ' ')}</Text>
            <Text selectable style={styles.value}>
              {display(value)}
            </Text>
          </View>
        ))
      ) : (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>
            {loading ? 'Loading the latest report…' : 'No report snapshot is available yet.'}
          </Text>
        </View>
      )}
      <Button
        label={entry ? (snapshot ? 'Refresh snapshot' : 'Load report') : 'Try again'}
        loading={loading}
        disabled={!session}
        onPress={() => (entry ? void refresh() : setRetry((value) => value + 1))}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    notice: {
      padding: 12,
      marginVertical: 10,
      borderRadius: radius.md,
      backgroundColor: colors.warningSoft,
    },
    noticeText: { color: colors.warningInk, fontSize: 12, lineHeight: 18 },
    filterCard: {
      padding: 14,
      marginBottom: 12,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    filterTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
    filterHint: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 4 },
    dateRow: { flexDirection: 'row', gap: 10, marginTop: 13 },
    singleDate: { maxWidth: 240, marginTop: 13 },
    filterActions: { flexDirection: 'row', gap: 10, marginTop: 13 },
    filterAction: { flex: 1, minHeight: 48, paddingHorizontal: 8 },
    error: {
      padding: 12,
      marginBottom: 10,
      borderRadius: radius.md,
      backgroundColor: colors.dangerSoft,
    },
    errorText: { color: colors.danger, fontSize: 12, lineHeight: 18 },
    row: { padding: 14, marginBottom: 8, borderRadius: radius.md, backgroundColor: colors.surface },
    label: { color: colors.inkMuted, fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
    value: { color: colors.ink, fontSize: 13, lineHeight: 19, marginTop: 5 },
    empty: { padding: 30, alignItems: 'center' },
    emptyText: { color: colors.inkMuted, fontSize: 13 },
  });
