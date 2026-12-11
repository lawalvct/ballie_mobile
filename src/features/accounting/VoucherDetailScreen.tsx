import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { AlertCircle, CheckCircle2, FileText, RefreshCw } from 'lucide-react-native';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { getApiErrorMessage } from '@/api/client';
import { fetchVoucher } from '@/api/vouchers';
import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { toCalendarDate } from '@/utils/calendar-date';

function routeValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

function numericAmount(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function VoucherDetailScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '\u20A6';
  const voucherId = Number(routeValue(params.id));
  const validVoucherId = Number.isInteger(voucherId) && voucherId > 0;

  const voucherQuery = useQuery({
    queryKey: ['accounting-voucher', session?.tenant.slug, voucherId],
    queryFn: () => fetchVoucher(session!.tenant.slug, voucherId),
    enabled: Boolean(session && validVoucherId),
  });

  const voucher = voucherQuery.data;
  const debitTotal = voucher?.entries.reduce((sum, entry) => sum + numericAmount(entry.debit_amount), 0) ?? 0;
  const creditTotal = voucher?.entries.reduce((sum, entry) => sum + numericAmount(entry.credit_amount), 0) ?? 0;
  const balanced = Math.abs(debitTotal - creditTotal) < 0.005;
  const posted = voucher?.status.toLocaleLowerCase() === 'posted';
  const money = (value: number | string | undefined) => `${currency}${numericAmount(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <Screen
      refreshControl={validVoucherId ? (
        <RefreshControl
          refreshing={voucherQuery.isRefetching && !voucherQuery.isLoading}
          onRefresh={() => void voucherQuery.refetch()}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      ) : undefined}>
      <AppHeader
        back
        title={voucher?.voucher_number || 'Voucher details'}
        subtitle={voucher ? `${voucher.voucher_type_name || voucher.voucher_type_code || 'Accounting voucher'} · ${toCalendarDate(voucher.voucher_date)}` : 'Accounting voucher'}
      />

      {!validVoucherId ? (
        <View style={styles.errorCard}><AlertCircle size={28} color={colors.danger} /><Text style={styles.errorTitle}>Invalid voucher</Text><Text style={styles.errorText}>This voucher link is not valid.</Text></View>
      ) : voucherQuery.isLoading ? (
        <View style={styles.loading}><ActivityIndicator size="large" color={colors.primary} /><Text style={styles.loadingText}>Loading voucher details...</Text></View>
      ) : voucherQuery.isError ? (
        <View style={styles.errorCard}>
          <AlertCircle size={30} color={colors.danger} />
          <Text style={styles.errorTitle}>Voucher could not be loaded</Text>
          <Text style={styles.errorText}>{getApiErrorMessage(voucherQuery.error)}</Text>
          <Pressable accessibilityRole="button" onPress={() => void voucherQuery.refetch()} style={styles.retry}><RefreshCw size={17} color={colors.white} /><Text style={styles.retryText}>Try again</Text></Pressable>
        </View>
      ) : voucher ? (
        <>
          <View style={styles.hero}>
            <View style={[styles.heroIcon, posted && styles.heroIconPosted]}><FileText size={25} color={posted ? colors.secondary : colors.primary} /></View>
            <View style={styles.flex}>
              <Text style={styles.heroLabel}>{voucher.voucher_type_name || voucher.voucher_type_code || 'Voucher'}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={styles.heroAmount}>{money(voucher.total_amount)}</Text>
            </View>
            <View style={[styles.statusBadge, posted && styles.statusBadgePosted]}><Text style={[styles.statusText, posted && styles.statusTextPosted]}>{voucher.status.toUpperCase()}</Text></View>
          </View>

          <Text style={styles.sectionTitle}>Voucher information</Text>
          <View style={styles.informationCard}>
            <View style={styles.informationRow}><Text style={styles.informationLabel}>Voucher date</Text><Text style={styles.informationValue}>{toCalendarDate(voucher.voucher_date) || '—'}</Text></View>
            <View style={styles.divider} />
            <View style={styles.informationRow}><Text style={styles.informationLabel}>Reference</Text><Text numberOfLines={2} style={styles.informationValue}>{voucher.reference_number || '—'}</Text></View>
            <View style={styles.divider} />
            <View style={styles.informationRow}><Text style={styles.informationLabel}>Created by</Text><Text numberOfLines={1} style={styles.informationValue}>{voucher.created_by?.name || '—'}</Text></View>
            {posted ? <><View style={styles.divider} /><View style={styles.informationRow}><Text style={styles.informationLabel}>Posted by</Text><Text numberOfLines={1} style={styles.informationValue}>{voucher.posted_by?.name || '—'}</Text></View></> : null}
          </View>

          {voucher.narration ? (
            <><Text style={styles.sectionTitle}>Narration</Text><View style={styles.narrationCard}><Text style={styles.narration}>{voucher.narration}</Text></View></>
          ) : null}

          <View style={styles.entriesHeading}>
            <Text style={styles.sectionTitle}>Journal entries</Text>
            <Text style={styles.entryCount}>{voucher.entries.length} entr{voucher.entries.length === 1 ? 'y' : 'ies'}</Text>
          </View>
          {voucher.entries.map((entry) => {
            const debit = numericAmount(entry.debit_amount);
            const credit = numericAmount(entry.credit_amount);
            return (
              <View key={entry.id} style={styles.entryCard}>
                <View style={styles.entryTop}>
                  <View style={styles.accountInitial}><Text style={styles.accountInitialText}>{(entry.ledger_account_name || 'A').charAt(0).toUpperCase()}</Text></View>
                  <View style={styles.flex}>
                    <Text numberOfLines={2} style={styles.accountName}>{entry.ledger_account_display_name || entry.ledger_account_name || 'Ledger account'}</Text>
                    <Text numberOfLines={1} style={styles.accountMeta}>{[entry.ledger_account_code, entry.account_group_name].filter(Boolean).join(' · ') || 'Account'}</Text>
                  </View>
                </View>
                {entry.particulars ? <Text style={styles.particulars}>{entry.particulars}</Text> : null}
                <View style={styles.amountRow}>
                  <View style={styles.entryAmount}><Text style={styles.amountLabel}>Debit</Text><Text style={[styles.amountValue, debit > 0 && styles.debitValue]}>{money(debit)}</Text></View>
                  <View style={styles.entryAmount}><Text style={styles.amountLabel}>Credit</Text><Text style={[styles.amountValue, credit > 0 && styles.creditValue]}>{money(credit)}</Text></View>
                </View>
              </View>
            );
          })}

          <View style={[styles.totalsCard, balanced && styles.totalsBalanced]}>
            <View style={styles.totalColumn}><Text style={styles.amountLabel}>Total debits</Text><Text style={styles.totalAmount}>{money(debitTotal)}</Text></View>
            <View style={styles.totalColumn}><Text style={styles.amountLabel}>Total credits</Text><Text style={styles.totalAmount}>{money(creditTotal)}</Text></View>
            <View style={styles.balanceLine}>{balanced ? <CheckCircle2 size={17} color={colors.secondary} /> : <AlertCircle size={17} color={colors.warning} />}<Text style={[styles.balanceText, balanced && styles.balanceTextReady]}>{balanced ? 'Voucher is Ballie' : `${money(Math.abs(debitTotal - creditTotal))} difference`}</Text></View>
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  flex: { flex: 1 },
  loading: { alignItems: 'center', paddingVertical: 90 },
  loadingText: { color: colors.inkMuted, fontSize: 12, marginTop: 12 },
  errorCard: { alignItems: 'center', padding: 28, marginTop: 30, borderRadius: radius.lg, backgroundColor: colors.dangerSoft },
  errorTitle: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 10 },
  errorText: { color: colors.inkMuted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 5 },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 16, paddingVertical: 11, marginTop: 16, borderRadius: radius.pill, backgroundColor: colors.primary },
  retryText: { color: colors.white, fontSize: 11, fontWeight: '900' },
  hero: { minHeight: 112, flexDirection: 'row', alignItems: 'center', gap: 13, padding: 16, marginTop: 8, borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card },
  heroIcon: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: colors.primarySoft },
  heroIconPosted: { backgroundColor: colors.secondarySoft },
  heroLabel: { color: colors.inkMuted, fontSize: 11, fontWeight: '700' },
  heroAmount: { color: colors.ink, fontSize: 23, fontWeight: '900', marginTop: 5 },
  statusBadge: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.warningSoft },
  statusText: { color: colors.warningInk, fontSize: 8, fontWeight: '900' },
  statusBadgePosted: { backgroundColor: colors.secondarySoft },
  statusTextPosted: { color: colors.secondary },
  sectionTitle: { color: colors.ink, fontSize: 14, fontWeight: '900', marginTop: 21, marginBottom: 9 },
  informationCard: { paddingHorizontal: 15, borderRadius: radius.lg, backgroundColor: colors.surface },
  informationRow: { minHeight: 51, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 20, paddingVertical: 11 },
  informationLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '700' },
  informationValue: { flex: 1, color: colors.ink, fontSize: 11, fontWeight: '800', textAlign: 'right' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  narrationCard: { padding: 15, borderRadius: radius.lg, backgroundColor: colors.surface },
  narration: { color: colors.ink, fontSize: 12, lineHeight: 19 },
  entriesHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  entryCount: { color: colors.inkMuted, fontSize: 9, fontWeight: '700', marginBottom: 10 },
  entryCard: { padding: 14, marginBottom: 10, borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card },
  entryTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  accountInitial: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.primarySoft },
  accountInitialText: { color: colors.primary, fontSize: 16, fontWeight: '900' },
  accountName: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  accountMeta: { color: colors.inkMuted, fontSize: 9, marginTop: 3 },
  particulars: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, paddingTop: 10, marginTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  amountRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  entryAmount: { flex: 1, padding: 10, borderRadius: radius.md, backgroundColor: colors.canvas },
  amountLabel: { color: colors.inkMuted, fontSize: 8, fontWeight: '800', textTransform: 'uppercase' },
  amountValue: { color: colors.inkMuted, fontSize: 12, fontWeight: '900', marginTop: 4 },
  debitValue: { color: colors.primary },
  creditValue: { color: colors.secondary },
  totalsCard: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 15, marginTop: 4, marginBottom: 16, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surface },
  totalsBalanced: { borderColor: colors.secondary, backgroundColor: colors.secondarySoft },
  totalColumn: { flex: 1, minWidth: 120 },
  totalAmount: { color: colors.ink, fontSize: 15, fontWeight: '900', marginTop: 5 },
  balanceLine: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  balanceText: { color: colors.warningInk, fontSize: 10, fontWeight: '900' },
  balanceTextReady: { color: colors.secondary },
});
