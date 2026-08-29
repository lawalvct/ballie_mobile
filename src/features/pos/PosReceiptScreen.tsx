import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ArrowLeft,
  CheckCircle2,
  Printer,
  ReceiptText,
  RefreshCw,
  Share2,
  ShoppingBag,
  TriangleAlert,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getApiErrorMessage } from '@/api/client';
import { fetchPosSale, type PosSaleDetail } from '@/api/pos';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import {
  getOutboxItem,
  getRecord,
  retryFailedOutboxRecord,
  type LocalRecord,
  type OutboxItem,
} from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { concisePosSyncError, posReceiptStatusLabel } from '@/features/pos/pos-receipt';
import {
  DEFAULT_THERMAL_PAPER,
  printThermalReceipt,
  type ThermalPaper,
} from '@/features/pos/pos-receipt-print';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { lockAppOrientation } from '@/utils/screen-orientation';

type ReceiptItem = {
  product_name?: string;
  name?: string;
  quantity?: number;
  unit_price?: number;
  discount_amount?: number;
  tax_rate?: number;
};

type ReceiptPayment = { method_name?: string; amount?: number };
type ReceiptTotals = {
  subtotal?: number;
  discount?: number;
  tax?: number;
  total?: number;
  paid?: number;
  change?: number;
};

const formatAmount = (value: unknown) =>
  Number(value ?? 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function serverSaleReceiptRecord(detail: PosSaleDetail): LocalRecord {
  return {
    syncUuid: `server-sale-${detail.id}`,
    serverId: String(detail.id),
    serverVersion: null,
    syncStatus: 'synced',
    updatedAt: detail.sale_date,
    data: {
      sale_number: detail.sale_number,
      status: detail.status,
      sale_date: detail.sale_date,
      notes: detail.notes ?? null,
      customer: detail.customer,
      user: detail.user,
      items: detail.items,
      payments: detail.payments.map((payment) => ({
        method_name: payment.payment_method?.name ?? 'Payment',
        amount: payment.amount,
        reference: payment.reference_number ?? null,
      })),
      totals: detail.totals,
    },
  };
}

export function PosReceiptScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { height } = useWindowDimensions();
  const compact = height < 480;
  const { syncUuid = '', saleId = '' } = useLocalSearchParams<{
    syncUuid?: string;
    saleId?: string;
  }>();
  const numericSaleId = Number(saleId);
  const auth = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const globalSyncStatus = useSyncStore((state) => state.status);
  const scopeKey = auth ? sessionScopeKey(auth) : null;
  const [record, setRecord] = useState<LocalRecord | null>(null);
  const [outbox, setOutbox] = useState<OutboxItem | null>(null);
  const [loadingRecord, setLoadingRecord] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [paper, setPaper] = useState<ThermalPaper>(DEFAULT_THERMAL_PAPER);
  const [printing, setPrinting] = useState(false);
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? 'NGN ';

  useFocusEffect(
    useCallback(() => {
      // Do not unlock on blur: the selling workspace is landscape too.
      // The root navigator owns the portrait reset when the POS flow is exited.
      void lockAppOrientation('landscape');
    }, []),
  );

  const load = useCallback(async () => {
    if (!scopeKey || (!syncUuid && (!Number.isInteger(numericSaleId) || numericSaleId <= 0))) {
      setLoadingRecord(false);
      return null;
    }
    setLoadError(null);
    try {
      if (!syncUuid) {
        if (!auth) return null;
        const detail = await fetchPosSale(auth.tenant.slug, numericSaleId);
        const serverRecord = serverSaleReceiptRecord(detail);
        setRecord(serverRecord);
        setOutbox(null);
        return { record: serverRecord, outbox: null };
      }
      const [savedRecord, savedOutbox] = await Promise.all([
        getRecord(scopeKey, 'sales', syncUuid),
        getOutboxItem(scopeKey, 'sales', syncUuid),
      ]);
      setRecord(savedRecord);
      setOutbox(savedOutbox);
      return { record: savedRecord, outbox: savedOutbox };
    } catch (error) {
      setRecord(null);
      setOutbox(null);
      setLoadError(getApiErrorMessage(error));
      return null;
    } finally {
      setLoadingRecord(false);
    }
  }, [auth, numericSaleId, scopeKey, syncUuid]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [globalSyncStatus, load]);

  const items = useMemo(
    () => (Array.isArray(record?.data.items) ? (record.data.items as ReceiptItem[]) : []),
    [record],
  );
  const payments = useMemo(
    () => (Array.isArray(record?.data.payments) ? (record.data.payments as ReceiptPayment[]) : []),
    [record],
  );
  const storedTotals =
    record?.data.totals && typeof record.data.totals === 'object'
      ? (record.data.totals as ReceiptTotals)
      : null;
  const subtotal = Number(
    record?.data.subtotal ??
      storedTotals?.subtotal ??
      items.reduce(
        (sum, item) => sum + Number(item.quantity ?? 0) * Number(item.unit_price ?? 0),
        0,
      ),
  );
  const discount = Number(
    record?.data.discount_amount ??
      storedTotals?.discount ??
      items.reduce((sum, item) => sum + Number(item.discount_amount ?? 0), 0),
  );
  const tax = Number(
    record?.data.tax_amount ??
      storedTotals?.tax ??
      items.reduce((sum, item) => {
        const base =
          Number(item.quantity ?? 0) * Number(item.unit_price ?? 0) -
          Number(item.discount_amount ?? 0);
        return sum + (base * Number(item.tax_rate ?? 0)) / 100;
      }, 0),
  );
  const total = Number(
    record?.data.total_amount ?? storedTotals?.total ?? subtotal - discount + tax,
  );
  const paid = Number(
    record?.data.paid_amount ??
      storedTotals?.paid ??
      payments.reduce((sum, payment) => sum + Number(payment.amount ?? 0), 0),
  );
  const change = Number(
    record?.data.change_amount ?? storedTotals?.change ?? Math.max(0, paid - total),
  );
  const reference = String(
    record?.data.sale_number ??
      record?.data.client_sale_number ??
      (syncUuid ? `MOBILE-${syncUuid.slice(0, 8).toUpperCase()}` : `SALE-${String(numericSaleId)}`),
  );
  const saleDate = String(record?.data.sale_date ?? record?.updatedAt ?? '');
  const displayDate = saleDate ? new Date(saleDate).toLocaleString() : 'Date unavailable';
  const itemNames = items.map((item) => item.product_name ?? item.name ?? 'Item');
  const syncError = concisePosSyncError(outbox?.error ?? null, itemNames);
  const statusLabel = record ? posReceiptStatusLabel(record.syncStatus) : 'Loading';
  const needsRetry = record?.syncStatus === 'pending' || record?.syncStatus === 'failed';
  const needsReview = record?.syncStatus === 'failed' || record?.syncStatus === 'conflict';
  const receiptUser =
    record?.data.user && typeof record.data.user === 'object'
      ? (record.data.user as { name?: string | null })
      : null;

  const receiptText = [
    bootstrap?.tenant.name ?? 'Sales receipt',
    reference,
    displayDate,
    '',
    ...items.map(
      (item) =>
        `${Number(item.quantity ?? 0)} x ${item.product_name ?? item.name ?? 'Item'} - ${currency}${formatAmount(Number(item.quantity ?? 0) * Number(item.unit_price ?? 0) - Number(item.discount_amount ?? 0))}`,
    ),
    '',
    `Subtotal: ${currency}${formatAmount(subtotal)}`,
    discount ? `Discount: -${currency}${formatAmount(discount)}` : '',
    tax ? `Tax: ${currency}${formatAmount(tax)}` : '',
    `Total: ${currency}${formatAmount(total)}`,
    `Paid: ${currency}${formatAmount(paid)}`,
    change ? `Change: ${currency}${formatAmount(change)}` : '',
    '',
    statusLabel,
  ]
    .filter(Boolean)
    .join('\n');

  const printReceipt = async () => {
    if (printing) return;
    setPrinting(true);
    try {
      await printThermalReceipt({
        businessName: bootstrap?.tenant.name ?? 'Sales receipt',
        reference,
        dateLabel: displayDate,
        currency,
        cashierName: receiptUser?.name ?? bootstrap?.user.name ?? null,
        note: typeof record?.data.notes === 'string' ? record.data.notes : null,
        paper,
        items: items.map((item) => ({
          name: item.product_name ?? item.name ?? 'Item',
          quantity: Number(item.quantity ?? 0),
          unitPrice: Number(item.unit_price ?? 0),
          discount: Number(item.discount_amount ?? 0),
        })),
        payments: payments.map((payment) => ({
          label: payment.method_name ?? 'Payment',
          amount: Number(payment.amount ?? 0),
        })),
        subtotal,
        discount,
        tax,
        total,
        paid,
        change,
      });
    } catch (error) {
      Alert.alert(
        'Could not print',
        error instanceof Error
          ? error.message
          : 'Check that your thermal printer service is installed and paired.',
      );
    } finally {
      setPrinting(false);
    }
  };

  const retrySync = async () => {
    if (!scopeKey || !record) return;
    setRefreshing(true);
    try {
      if (record.syncStatus === 'failed') {
        await retryFailedOutboxRecord(scopeKey, 'sales', syncUuid);
      }
      await sync();
      const latest = await load();
      if (latest?.record?.syncStatus === 'failed') {
        const message = concisePosSyncError(latest.outbox?.error ?? null, itemNames);
        Alert.alert('Sale not posted', message ?? 'Review this sale in Sync Centre.');
      } else if (useSyncStore.getState().status === 'error') {
        Alert.alert('Could not sync', useSyncStore.getState().error ?? 'Please try again.');
      }
    } catch (error) {
      Alert.alert('Could not sync', error instanceof Error ? error.message : 'Please try again.');
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.safe}>
      <StatusBar animated hidden />
      <View style={[styles.toolbar, compact && styles.toolbarCompact]}>
        <Pressable
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <ArrowLeft size={20} color={colors.ink} />
        </Pressable>
        <View style={styles.receiptMark}>
          <ReceiptText size={18} color={colors.white} />
        </View>
        <View style={styles.toolbarCopy}>
          <Text style={styles.toolbarTitle}>Sale receipt</Text>
          <Text numberOfLines={1} style={styles.toolbarMeta}>
            {reference}
          </Text>
        </View>
        {record ? <SyncStatusBadge status={record.syncStatus} /> : null}
      </View>

      {loadingRecord ? (
        <View style={styles.statePanel}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : !record ? (
        <View style={styles.statePanel}>
          <Text style={styles.stateTitle}>Receipt unavailable</Text>
          <Text style={styles.stateText}>
            {loadError ?? 'This saved sale is not available on this device.'}
          </Text>
          {numericSaleId > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setLoadingRecord(true);
                void load();
              }}
              style={styles.loadRetryButton}
            >
              <RefreshCw size={16} color={colors.primary} />
              <Text style={styles.loadRetryText}>Try again</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={styles.workspace}>
          <View style={[styles.receiptPane, compact && styles.receiptPaneCompact]}>
            <ScrollView
              contentContainerStyle={styles.paperContent}
              showsVerticalScrollIndicator={false}
              style={styles.paper}
            >
              <View style={styles.businessRow}>
                <CompanyLogo
                  hideFallback
                  logoUrl={bootstrap?.tenant.logo_url}
                  name={bootstrap?.tenant.name}
                  radius={12}
                  size={42}
                  style={styles.receiptLogo}
                />
                <View style={styles.businessCopy}>
                  <Text numberOfLines={1} style={styles.businessName}>
                    {bootstrap?.tenant.name ?? 'Your business'}
                  </Text>
                  <Text style={styles.date}>{displayDate}</Text>
                </View>
                <View style={styles.referencePill}>
                  <Text numberOfLines={1} style={styles.referenceText}>
                    {reference}
                  </Text>
                </View>
              </View>

              <View style={styles.rule} />
              <View style={styles.tableHeader}>
                <Text style={styles.tableHeaderItem}>Item</Text>
                <Text style={styles.tableHeaderAmount}>Amount</Text>
              </View>
              {items.length ? (
                items.map((item, index) => (
                  <View
                    key={`${item.product_name ?? item.name ?? 'item'}-${index}`}
                    style={styles.line}
                  >
                    <View style={styles.lineCopy}>
                      <Text numberOfLines={1} style={styles.itemName}>
                        {item.product_name ?? item.name ?? 'Item'}
                      </Text>
                      <Text style={styles.itemMeta}>
                        {Number(item.quantity ?? 0)} x {currency}
                        {formatAmount(item.unit_price)}
                      </Text>
                    </View>
                    <Text style={styles.lineAmount}>
                      {currency}
                      {formatAmount(
                        Number(item.quantity ?? 0) * Number(item.unit_price ?? 0) -
                          Number(item.discount_amount ?? 0),
                      )}
                    </Text>
                  </View>
                ))
              ) : (
                <Text style={styles.itemMeta}>Items unavailable</Text>
              )}

              <View style={styles.rule} />
              <View style={styles.summaryGrid}>
                <View style={styles.summaryColumn}>
                  <Summary label="Subtotal" value={`${currency}${formatAmount(subtotal)}`} />
                  {discount > 0 ? (
                    <Summary label="Discount" value={`-${currency}${formatAmount(discount)}`} />
                  ) : null}
                  {tax > 0 ? (
                    <Summary label="Tax" value={`${currency}${formatAmount(tax)}`} />
                  ) : null}
                </View>
                <View style={styles.receiptTotal}>
                  <Text style={styles.receiptTotalLabel}>Total</Text>
                  <Text style={styles.receiptTotalValue}>
                    {currency}
                    {formatAmount(total)}
                  </Text>
                </View>
              </View>
            </ScrollView>
          </View>

          <ScrollView
            contentContainerStyle={[styles.actionPane, compact && styles.actionPaneCompact]}
            showsVerticalScrollIndicator={false}
            style={styles.actionPaneScroll}
          >
            <View
              style={[
                styles.statusCard,
                record.syncStatus === 'synced' && styles.statusCardSynced,
                (record.syncStatus === 'pending' || record.syncStatus === 'draft') &&
                  styles.statusCardPending,
                needsReview && styles.statusCardFailed,
              ]}
            >
              <View style={styles.statusIcon}>
                {needsReview ? (
                  <TriangleAlert size={23} color={colors.danger} />
                ) : record.syncStatus === 'synced' ? (
                  <CheckCircle2 size={24} color={colors.secondary} />
                ) : (
                  <RefreshCw size={22} color={colors.warning} />
                )}
              </View>
              <View style={styles.statusCopy}>
                <Text style={styles.statusTitle}>Sale saved</Text>
                <Text style={styles.statusText}>{statusLabel}</Text>
              </View>
              <SyncStatusBadge status={record.syncStatus} />
            </View>

            <LinearGradient
              colors={[colors.primary, colors.primaryDark]}
              end={{ x: 1, y: 1 }}
              start={{ x: 0, y: 0 }}
              style={[styles.totalCard, compact && styles.totalCardCompact]}
            >
              <Text style={styles.totalCardLabel}>TOTAL</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={styles.totalCardAmount}>
                {currency}
                {formatAmount(total)}
              </Text>
              <View style={styles.paymentRow}>
                <View>
                  <Text style={styles.paymentLabel}>Paid</Text>
                  <Text style={styles.paymentValue}>
                    {currency}
                    {formatAmount(paid)}
                  </Text>
                </View>
                <View style={styles.paymentRight}>
                  <Text style={styles.paymentLabel}>Change</Text>
                  <Text style={styles.paymentValue}>
                    {currency}
                    {formatAmount(change)}
                  </Text>
                </View>
              </View>
            </LinearGradient>

            {needsReview ? (
              <Pressable onPress={() => router.push('/sync-center')} style={styles.errorCard}>
                <TriangleAlert size={17} color={colors.danger} />
                <View style={styles.errorCopy}>
                  <Text numberOfLines={2} style={styles.errorText}>
                    {syncError ?? 'Review this sale in Sync Centre.'}
                  </Text>
                  <Text style={styles.reviewText}>Open Sync Centre</Text>
                </View>
              </Pressable>
            ) : null}

            <View style={styles.printBlock}>
              <View style={styles.paperRow}>
                <Text style={styles.paperLabel}>Roll width</Text>
                {(['58mm', '80mm'] as const).map((size) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: paper === size }}
                    key={size}
                    onPress={() => setPaper(size)}
                    style={[styles.paperChip, paper === size && styles.paperChipActive]}
                  >
                    <Text
                      style={[styles.paperChipText, paper === size && styles.paperChipTextActive]}
                    >
                      {size}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Pressable
                accessibilityLabel="Print receipt on a thermal printer"
                accessibilityRole="button"
                disabled={printing}
                onPress={() => void printReceipt()}
                style={({ pressed }) => [
                  styles.printButton,
                  pressed && styles.buttonPressed,
                  printing && styles.buttonDisabled,
                ]}
              >
                {printing ? (
                  <ActivityIndicator color={colors.white} size="small" />
                ) : (
                  <Printer size={17} color={colors.white} />
                )}
                <Text style={styles.printButtonText}>
                  {printing ? 'Opening printer' : 'Print receipt'}
                </Text>
              </Pressable>
              {compact ? null : (
                <Text style={styles.printHint}>
                  Sends the receipt to the print service paired with your Bluetooth or Wi-Fi thermal
                  printer.
                </Text>
              )}
            </View>

            <View style={styles.actions}>
              <ActionButton
                icon={<Share2 size={17} color={colors.primary} />}
                label="Share"
                onPress={() =>
                  void Share.share({ title: `Receipt ${reference}`, message: receiptText })
                }
                secondary
              />
              <ActionButton
                icon={<ShoppingBag size={17} color={colors.white} />}
                label="New sale"
                onPress={() => router.back()}
              />
            </View>
            {needsRetry ? (
              <Pressable
                disabled={refreshing}
                onPress={() => void retrySync()}
                style={({ pressed }) => [
                  styles.retryButton,
                  pressed && styles.buttonPressed,
                  refreshing && styles.buttonDisabled,
                ]}
              >
                {refreshing ? (
                  <ActivityIndicator color={colors.primary} size="small" />
                ) : (
                  <RefreshCw size={16} color={colors.primary} />
                )}
                <Text style={styles.retryText}>
                  {record.syncStatus === 'failed' ? 'Retry sync' : 'Sync now'}
                </Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </View>
      )}
    </SafeAreaView>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  const { styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.summary}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

function ActionButton({
  icon,
  label,
  onPress,
  secondary = false,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  secondary?: boolean;
}) {
  const { styles } = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionButton,
        secondary && styles.actionButtonSecondary,
        pressed && styles.buttonPressed,
      ]}
    >
      {icon}
      <Text style={[styles.actionButtonText, secondary && styles.actionButtonTextSecondary]}>
        {label}
      </Text>
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.canvas },
    toolbar: {
      minHeight: 58,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    toolbarCompact: { minHeight: 46 },
    backButton: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.canvas,
    },
    receiptMark: {
      width: 37,
      height: 37,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.primaryDark,
      ...shadow.card,
    },
    toolbarCopy: { flex: 1, minWidth: 0 },
    toolbarTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' },
    toolbarMeta: { color: colors.inkMuted, fontSize: 9, marginTop: 2 },
    workspace: { flex: 1, minHeight: 0, flexDirection: 'row' },
    receiptPane: { flex: 1.55, minWidth: 0, padding: 12, paddingRight: 6 },
    receiptPaneCompact: { padding: 8, paddingRight: 5 },
    paper: {
      flex: 1,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    paperContent: { padding: 16 },
    businessRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    receiptLogo: { flexShrink: 0 },
    businessCopy: { flex: 1, minWidth: 0 },
    businessName: { color: colors.ink, fontSize: 15, fontWeight: '900' },
    date: { color: colors.inkMuted, fontSize: 9, marginTop: 3 },
    referencePill: {
      maxWidth: '40%',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    referenceText: { color: colors.primary, fontSize: 9, fontWeight: '900' },
    rule: { height: StyleSheet.hairlineWidth, marginVertical: 12, backgroundColor: colors.border },
    tableHeader: { flexDirection: 'row', paddingBottom: 7 },
    tableHeaderItem: { flex: 1, color: colors.inkMuted, fontSize: 8, fontWeight: '900' },
    tableHeaderAmount: { color: colors.inkMuted, fontSize: 8, fontWeight: '900' },
    line: { minHeight: 39, flexDirection: 'row', alignItems: 'center', gap: 12 },
    lineCopy: { flex: 1, minWidth: 0 },
    itemName: { color: colors.ink, fontSize: 11, fontWeight: '800' },
    itemMeta: { color: colors.inkMuted, fontSize: 9, marginTop: 2 },
    lineAmount: { color: colors.ink, fontSize: 11, fontWeight: '900' },
    summaryGrid: { flexDirection: 'row', alignItems: 'flex-end', gap: 22 },
    summaryColumn: { flex: 1 },
    summary: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
    summaryLabel: { color: colors.inkMuted, fontSize: 10 },
    summaryValue: { color: colors.ink, fontSize: 10, fontWeight: '800' },
    receiptTotal: { alignItems: 'flex-end' },
    receiptTotalLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '800' },
    receiptTotalValue: { color: colors.primary, fontSize: 18, fontWeight: '900', marginTop: 2 },
    actionPaneScroll: { flex: 1, minWidth: 280 },
    actionPane: { flexGrow: 1, gap: 10, padding: 12, paddingLeft: 6 },
    actionPaneCompact: { gap: 7, padding: 8, paddingLeft: 5 },
    statusCard: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      padding: 11,
      borderRadius: radius.md,
    },
    statusCardSynced: { backgroundColor: colors.secondarySoft },
    statusCardPending: { backgroundColor: colors.warningSoft },
    statusCardFailed: { backgroundColor: colors.dangerSoft },
    statusIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    statusCopy: { flex: 1, minWidth: 0 },
    statusTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
    statusText: { color: colors.inkMuted, fontSize: 9, fontWeight: '700', marginTop: 2 },
    totalCard: { padding: 16, borderRadius: radius.lg, ...shadow.card },
    totalCardCompact: { paddingVertical: 12 },
    totalCardLabel: { color: 'rgba(255,255,255,0.72)', fontSize: 9, fontWeight: '900' },
    totalCardAmount: { color: colors.white, fontSize: 29, fontWeight: '900', marginTop: 4 },
    paymentRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 12,
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: 'rgba(255,255,255,0.28)',
    },
    paymentRight: { alignItems: 'flex-end' },
    paymentLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 8, fontWeight: '800' },
    paymentValue: { color: colors.white, fontSize: 11, fontWeight: '900', marginTop: 2 },
    errorCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      padding: 10,
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: radius.md,
      backgroundColor: colors.dangerSoft,
    },
    errorCopy: { flex: 1, minWidth: 0 },
    errorText: { color: colors.ink, fontSize: 9, lineHeight: 13, fontWeight: '700' },
    reviewText: { color: colors.danger, fontSize: 8, fontWeight: '900', marginTop: 2 },
    printBlock: { gap: 7, marginTop: 'auto' },
    paperRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    paperLabel: { flex: 1, color: colors.inkMuted, fontSize: 9, fontWeight: '800' },
    paperChip: {
      minWidth: 52,
      paddingHorizontal: 10,
      paddingVertical: 6,
      alignItems: 'center',
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    paperChipActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    paperChipText: { color: colors.inkMuted, fontSize: 10, fontWeight: '900' },
    paperChipTextActive: { color: colors.primary },
    printButton: {
      minHeight: 43,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      borderRadius: 14,
      backgroundColor: colors.primaryDark,
    },
    printButtonText: { color: colors.white, fontSize: 11, fontWeight: '900' },
    printHint: { color: colors.inkMuted, fontSize: 8, lineHeight: 11 },
    actions: { flexDirection: 'row', gap: 8 },
    actionButton: {
      flex: 1,
      minHeight: 43,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      borderRadius: 14,
      backgroundColor: colors.primary,
    },
    actionButtonSecondary: {
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.surface,
    },
    actionButtonText: { color: colors.white, fontSize: 11, fontWeight: '900' },
    actionButtonTextSecondary: { color: colors.primary },
    retryButton: {
      minHeight: 40,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
    },
    retryText: { color: colors.primary, fontSize: 10, fontWeight: '900' },
    buttonPressed: { opacity: 0.82, transform: [{ scale: 0.985 }] },
    buttonDisabled: { opacity: 0.55 },
    statePanel: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
    stateTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' },
    stateText: { color: colors.inkMuted, fontSize: 10, marginTop: 4 },
    loadRetryButton: {
      minHeight: 40,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      paddingHorizontal: 14,
      marginTop: 14,
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    loadRetryText: { color: colors.primary, fontSize: 10, fontWeight: '900' },
  });
