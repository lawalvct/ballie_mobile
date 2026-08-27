import { useQuery } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { AlertCircle, BookOpen, RefreshCw } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { getApiErrorMessage } from '@/api/client';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { DateField } from '@/components/ui/DateField';
import { Screen } from '@/components/ui/Screen';
import { sessionScopeKey } from '@/database/scope';
import { loadCachedLedgerStatement } from '@/features/accounting/ledger-account-offline';
import { LedgerOfflineNotice } from '@/features/accounting/LedgerOfflineNotice';
import {
  cleanupOfflineInvoicePdfCacheUri,
  generateOfflineInvoicePdf,
  saveOfflineInvoicePdf,
} from '@/features/documents/offline-invoice-pdf';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

import { ledgerStatementPdfFileName, renderLedgerStatementHtml } from './ledger-statement-document';

type DateRange = { fromDate: string; toDate: string };

function routeValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function numericAmount(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function localDate(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function thisMonthRange(): DateRange {
  const today = new Date();
  return {
    fromDate: localDate(new Date(today.getFullYear(), today.getMonth(), 1)),
    toDate: localDate(today),
  };
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function LedgerStatementScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const syncStatus = useSyncStore((state) => state.status);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const currency =
    bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '\u20A6';
  const tenantName = bootstrap?.tenant.name ?? session?.tenant.name ?? 'Ballie';
  const accountId = Number(routeValue(params.id));
  const validAccountId = Number.isInteger(accountId) && accountId > 0;
  const initialRange = useMemo(() => thisMonthRange(), []);
  const [draftRange, setDraftRange] = useState<DateRange>(initialRange);
  const [appliedRange, setAppliedRange] = useState<DateRange>(initialRange);
  const [creatingPdf, setCreatingPdf] = useState(false);

  const quickRanges = useMemo(() => {
    const today = new Date();
    const lastThirtyDays = new Date(today);
    lastThirtyDays.setDate(today.getDate() - 29);
    return [
      { label: 'This month', range: thisMonthRange() },
      {
        label: 'This year',
        range: { fromDate: `${today.getFullYear()}-01-01`, toDate: localDate(today) },
      },
      {
        label: 'Last 30 days',
        range: { fromDate: localDate(lastThirtyDays), toDate: localDate(today) },
      },
      { label: 'All time', range: { fromDate: '', toDate: '' } },
    ];
  }, []);

  const statementQuery = useQuery({
    queryKey: [
      'cached-ledger-statement',
      scopeKey,
      accountId,
      appliedRange.fromDate,
      appliedRange.toDate,
    ],
    queryFn: () => loadCachedLedgerStatement(scopeKey!, accountId, appliedRange),
    enabled: Boolean(scopeKey && validAccountId),
  });
  const { refetch } = statementQuery;
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );
  useEffect(
    () =>
      useSyncStore.subscribe((state, previous) => {
        if (previous.status === 'syncing' && state.status !== 'syncing') void refetch();
      }),
    [refetch],
  );

  const refresh = useCallback(async () => {
    await sync();
    await refetch();
  }, [refetch, sync]);

  const cached = statementQuery.data;
  const statement = cached?.data;
  const account = statement?.ledger_account;
  const money = (value: number | string | undefined) =>
    `${currency}${Math.abs(numericAmount(value)).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  const balance = (value: number | string | undefined) =>
    `${money(value)} ${numericAmount(value) >= 0 ? 'DR' : 'CR'}`;

  const selectQuickRange = (range: DateRange) => {
    setDraftRange(range);
    setAppliedRange(range);
  };

  const applyCustomRange = () => {
    const fromDate = draftRange.fromDate.trim();
    const toDate = draftRange.toDate.trim();
    if ((fromDate && !validDate(fromDate)) || (toDate && !validDate(toDate))) {
      Alert.alert('Check the dates', 'Enter dates as YYYY-MM-DD, for example 2026-08-27.');
      return;
    }
    if (fromDate && toDate && fromDate > toDate) {
      Alert.alert('Check the date range', 'The From date cannot be after the To date.');
      return;
    }
    setAppliedRange({ fromDate, toDate });
  };

  const downloadPdf = async () => {
    if (!statement || creatingPdf) return;
    let temporaryUri: string | null = null;
    setCreatingPdf(true);
    try {
      const fileName = ledgerStatementPdfFileName(statement);
      const pdf = await generateOfflineInvoicePdf({
        html: renderLedgerStatementHtml({ statement, tenantName, currency }),
        fileName,
      });
      temporaryUri = pdf.uri;
      const result = await saveOfflineInvoicePdf(pdf);
      if (result.status === 'saved') {
        Alert.alert(
          'Statement saved',
          'The ledger statement PDF was saved to the folder you selected.',
        );
      } else if (result.status === 'shared') {
        Alert.alert('Statement ready', 'The ledger statement PDF is ready in the selected app.');
      }
    } catch (error) {
      Alert.alert('Could not create PDF', getApiErrorMessage(error));
    } finally {
      if (temporaryUri) await cleanupOfflineInvoicePdfCacheUri(temporaryUri).catch(() => false);
      setCreatingPdf(false);
    }
  };

  const selectedRange = (range: DateRange) =>
    appliedRange.fromDate === range.fromDate && appliedRange.toDate === range.toDate;

  return (
    <Screen
      refreshControl={
        validAccountId ? (
          <RefreshControl
            refreshing={
              syncStatus === 'syncing' || (statementQuery.isRefetching && !statementQuery.isLoading)
            }
            onRefresh={() => void refresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        ) : undefined
      }
    >
      <AppHeader
        back
        title="Ledger statement"
        subtitle={account ? `${account.code} · ${account.name}` : 'Posted account activity'}
      />

      {validAccountId ? (
        <LedgerOfflineNotice
          ready={cached?.ready === true}
          lastSyncedAt={cached?.lastSyncedAt ?? null}
        />
      ) : null}

      {!validAccountId ? (
        <View style={styles.errorCard}>
          <AlertCircle size={28} color={colors.danger} />
          <Text style={styles.errorTitle}>Invalid account</Text>
          <Text style={styles.errorText}>This ledger statement link is not valid.</Text>
        </View>
      ) : (
        <>
          <View style={styles.filterCard}>
            <Text style={styles.filterTitle}>Statement period</Text>
            <View style={styles.quickRow}>
              {quickRanges.map((item) => (
                <Pressable
                  key={item.label}
                  accessibilityRole="button"
                  onPress={() => selectQuickRange(item.range)}
                  style={({ pressed }) => [
                    styles.quickChip,
                    selectedRange(item.range) && styles.quickChipSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.quickText,
                      selectedRange(item.range) && styles.quickTextSelected,
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.dateRow}>
              <DateField
                label="From"
                title="Statement start date"
                value={draftRange.fromDate}
                onChange={(fromDate) => setDraftRange((range) => ({ ...range, fromDate }))}
                placeholder="Beginning"
                maximumDate={draftRange.toDate || undefined}
              />
              <DateField
                label="To"
                title="Statement end date"
                value={draftRange.toDate}
                onChange={(toDate) => setDraftRange((range) => ({ ...range, toDate }))}
                placeholder="Present"
                minimumDate={draftRange.fromDate || undefined}
              />
            </View>
            <Button
              label="Apply dates"
              variant="secondary"
              onPress={applyCustomRange}
              style={styles.applyButton}
            />
          </View>

          {statementQuery.isLoading ? (
            <View style={styles.loading}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.loadingText}>Preparing ledger statement...</Text>
            </View>
          ) : statementQuery.isError ? (
            <View style={styles.errorCard}>
              <AlertCircle size={30} color={colors.danger} />
              <Text style={styles.errorTitle}>Saved statement could not be read</Text>
              <Text style={styles.errorText}>
                {statementQuery.error instanceof Error
                  ? statementQuery.error.message
                  : 'Try reopening the screen.'}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void refresh()}
                style={styles.retry}
              >
                <RefreshCw size={17} color={colors.white} />
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          ) : !cached?.ready ? (
            <View style={styles.errorCard}>
              <BookOpen size={30} color={colors.inkMuted} />
              <Text style={styles.errorTitle}>Statement not saved yet</Text>
              <Text style={styles.errorText}>
                Connect and sync once to save posted vouchers and ledger entries for offline
                statements.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void refresh()}
                style={styles.retry}
              >
                <RefreshCw size={17} color={colors.white} />
                <Text style={styles.retryText}>Sync statement</Text>
              </Pressable>
            </View>
          ) : statement ? (
            <>
              <View style={styles.statementHeader}>
                <View style={styles.flex}>
                  <Text style={styles.accountCode}>{statement.ledger_account.code}</Text>
                  <Text style={styles.accountName}>{statement.ledger_account.name}</Text>
                  <Text style={styles.periodText}>
                    {statement.filters.from_date || 'Beginning'} to{' '}
                    {statement.filters.to_date || 'present'}
                  </Text>
                </View>
                <View style={styles.countBadge}>
                  <Text style={styles.countValue}>{statement.summary.transaction_count}</Text>
                  <Text style={styles.countLabel}>POSTED</Text>
                </View>
              </View>

              <View style={styles.summaryGrid}>
                <View style={styles.summaryCard}>
                  <Text style={styles.summaryLabel}>Opening</Text>
                  <Text numberOfLines={1} adjustsFontSizeToFit style={styles.summaryValue}>
                    {balance(statement.summary.period_opening)}
                  </Text>
                </View>
                <View style={[styles.summaryCard, styles.debitCard]}>
                  <Text style={styles.summaryLabel}>Debits</Text>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[styles.summaryValue, styles.debitText]}
                  >
                    {money(statement.summary.total_debits)}
                  </Text>
                </View>
                <View style={[styles.summaryCard, styles.creditCard]}>
                  <Text style={styles.summaryLabel}>Credits</Text>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[styles.summaryValue, styles.creditText]}
                  >
                    {money(statement.summary.total_credits)}
                  </Text>
                </View>
                <View style={[styles.summaryCard, styles.closingCard]}>
                  <Text style={styles.summaryLabel}>Closing</Text>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[styles.summaryValue, styles.closingText]}
                  >
                    {balance(statement.summary.closing_balance)}
                  </Text>
                </View>
              </View>

              <Button
                label={creatingPdf ? 'Creating PDF...' : 'Download statement PDF'}
                loading={creatingPdf}
                disabled={creatingPdf}
                onPress={() => void downloadPdf()}
                style={styles.downloadButton}
              />

              <View style={styles.sectionHeading}>
                <Text style={styles.sectionTitle}>Transactions</Text>
                <Text style={styles.sectionCount}>
                  {statement.summary.transaction_count} posted
                </Text>
              </View>

              {statement.transactions.length ? (
                statement.transactions.map((transaction) => {
                  const debit = numericAmount(transaction.debit_amount);
                  const credit = numericAmount(transaction.credit_amount);
                  return (
                    <View key={transaction.id} style={styles.transactionCard}>
                      <View style={styles.transactionTop}>
                        <View style={styles.flex}>
                          <Text numberOfLines={1} style={styles.voucherNumber}>
                            {transaction.voucher_number || 'Voucher'}
                          </Text>
                          <Text style={styles.transactionMeta}>
                            {transaction.voucher_type ||
                              transaction.voucher_type_code ||
                              'Posted voucher'}{' '}
                            · {transaction.voucher_date || 'No date'}
                          </Text>
                        </View>
                        <Text style={styles.runningBalance}>
                          {balance(transaction.running_balance)}
                        </Text>
                      </View>
                      <Text numberOfLines={3} style={styles.particulars}>
                        {transaction.particulars || 'Transaction'}
                      </Text>
                      <View style={styles.amountRow}>
                        <View style={styles.amountColumn}>
                          <Text style={styles.amountLabel}>DEBIT</Text>
                          <Text style={[styles.amountValue, styles.debitText]}>
                            {debit > 0 ? money(debit) : '—'}
                          </Text>
                        </View>
                        <View style={styles.amountDivider} />
                        <View style={styles.amountColumn}>
                          <Text style={styles.amountLabel}>CREDIT</Text>
                          <Text style={[styles.amountValue, styles.creditText]}>
                            {credit > 0 ? money(credit) : '—'}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })
              ) : (
                <View style={styles.emptyCard}>
                  <BookOpen size={30} color={colors.inkMuted} />
                  <Text style={styles.emptyTitle}>No posted transactions</Text>
                  <Text style={styles.emptyText}>
                    Try another period or post a voucher to this ledger account.
                  </Text>
                </View>
              )}
            </>
          ) : (
            <View style={styles.errorCard}>
              <BookOpen size={30} color={colors.inkMuted} />
              <Text style={styles.errorTitle}>Account not found</Text>
              <Text style={styles.errorText}>
                This ledger account may have been removed since the last sync.
              </Text>
            </View>
          )}
        </>
      )}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    pressed: { opacity: 0.82 },
    filterCard: {
      padding: 15,
      marginTop: 8,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    filterTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
    quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 12 },
    quickChip: {
      minHeight: 34,
      justifyContent: 'center',
      paddingHorizontal: 11,
      borderRadius: radius.pill,
      backgroundColor: colors.canvas,
      borderWidth: 1,
      borderColor: colors.border,
    },
    quickChipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
    quickText: { color: colors.inkMuted, fontSize: 9, fontWeight: '800' },
    quickTextSelected: { color: colors.white },
    dateRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
    applyButton: { minHeight: 44, marginTop: 11 },
    loading: { alignItems: 'center', paddingVertical: 70 },
    loadingText: { color: colors.inkMuted, fontSize: 11, marginTop: 12 },
    errorCard: {
      alignItems: 'center',
      padding: 28,
      marginTop: 24,
      borderRadius: radius.lg,
      backgroundColor: colors.dangerSoft,
    },
    errorTitle: { color: colors.ink, fontSize: 16, fontWeight: '900', marginTop: 10 },
    errorText: {
      color: colors.inkMuted,
      fontSize: 11,
      lineHeight: 17,
      textAlign: 'center',
      marginTop: 5,
    },
    retry: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingHorizontal: 16,
      paddingVertical: 11,
      marginTop: 16,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
    retryText: { color: colors.white, fontSize: 11, fontWeight: '900' },
    statementHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 16,
      marginTop: 16,
      borderRadius: radius.lg,
      backgroundColor: colors.primarySoft,
    },
    accountCode: { color: colors.primary, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
    accountName: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 3 },
    periodText: { color: colors.inkMuted, fontSize: 9, marginTop: 5 },
    countBadge: {
      minWidth: 58,
      alignItems: 'center',
      paddingHorizontal: 9,
      paddingVertical: 10,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    countValue: { color: colors.primary, fontSize: 18, fontWeight: '900' },
    countLabel: { color: colors.inkMuted, fontSize: 7, fontWeight: '800', marginTop: 2 },
    summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
    summaryCard: {
      width: '48%',
      minHeight: 82,
      justifyContent: 'center',
      padding: 13,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    debitCard: { backgroundColor: colors.primarySoft },
    creditCard: { backgroundColor: colors.secondarySoft },
    closingCard: { backgroundColor: colors.warningSoft },
    summaryLabel: {
      color: colors.inkMuted,
      fontSize: 8,
      fontWeight: '800',
      textTransform: 'uppercase',
    },
    summaryValue: { color: colors.ink, fontSize: 14, fontWeight: '900', marginTop: 7 },
    debitText: { color: colors.primary },
    creditText: { color: colors.secondary },
    closingText: { color: colors.warningInk },
    downloadButton: { marginTop: 13 },
    sectionHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 23,
      marginBottom: 10,
    },
    sectionTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' },
    sectionCount: { color: colors.inkMuted, fontSize: 9, fontWeight: '800' },
    transactionCard: {
      padding: 14,
      marginBottom: 10,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    transactionTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    voucherNumber: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    transactionMeta: { color: colors.inkMuted, fontSize: 8, marginTop: 4 },
    runningBalance: { color: colors.ink, fontSize: 10, fontWeight: '900' },
    particulars: { color: colors.inkMuted, fontSize: 10, lineHeight: 16, paddingVertical: 11 },
    amountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    amountColumn: { flex: 1 },
    amountDivider: {
      width: StyleSheet.hairlineWidth,
      height: 30,
      marginHorizontal: 12,
      backgroundColor: colors.border,
    },
    amountLabel: { color: colors.inkMuted, fontSize: 7, fontWeight: '800' },
    amountValue: { fontSize: 11, fontWeight: '900', marginTop: 3 },
    emptyCard: {
      alignItems: 'center',
      padding: 30,
      marginBottom: 18,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    emptyTitle: { color: colors.ink, fontSize: 14, fontWeight: '900', marginTop: 10 },
    emptyText: {
      color: colors.inkMuted,
      fontSize: 10,
      lineHeight: 15,
      textAlign: 'center',
      marginTop: 5,
    },
  });
