import { router, useLocalSearchParams } from 'expo-router';
import { CheckCircle2, RefreshCw, Share2 } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Share, StyleSheet, Text, View } from 'react-native';

import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { CompanyLogo } from '@/components/company/CompanyLogo';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { getRecord, type LocalRecord } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type ReceiptItem = {
  product_name?: string;
  name?: string;
  quantity?: number;
  unit_price?: number;
  discount_amount?: number;
  tax_rate?: number;
};

type ReceiptPayment = { method_name?: string; amount?: number };
type ReceiptTotals = { subtotal?: number; discount?: number; tax?: number; total?: number; paid?: number; change?: number };

const formatAmount = (value: unknown) => Number(value ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function PosReceiptScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { syncUuid = '' } = useLocalSearchParams<{ syncUuid?: string }>();
  const auth = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const scopeKey = auth ? sessionScopeKey(auth) : null;
  const [record, setRecord] = useState<LocalRecord | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? 'NGN ';

  const load = useCallback(async () => {
    if (!scopeKey || !syncUuid) return;
    setRecord(await getRecord(scopeKey, 'sales', syncUuid));
  }, [scopeKey, syncUuid]);

  useEffect(() => {
    if (!scopeKey || !syncUuid) return;
    let active = true;
    void getRecord(scopeKey, 'sales', syncUuid).then((saved) => { if (active) setRecord(saved); });
    return () => { active = false; };
  }, [scopeKey, syncUuid]);

  const items = useMemo(() => Array.isArray(record?.data.items) ? record.data.items as ReceiptItem[] : [], [record]);
  const payments = useMemo(() => Array.isArray(record?.data.payments) ? record.data.payments as ReceiptPayment[] : [], [record]);
  const storedTotals = record?.data.totals && typeof record.data.totals === 'object' ? record.data.totals as ReceiptTotals : null;
  const subtotal = Number(record?.data.subtotal ?? storedTotals?.subtotal ?? items.reduce((sum, item) => sum + Number(item.quantity ?? 0) * Number(item.unit_price ?? 0), 0));
  const discount = Number(record?.data.discount_amount ?? storedTotals?.discount ?? items.reduce((sum, item) => sum + Number(item.discount_amount ?? 0), 0));
  const tax = Number(record?.data.tax_amount ?? storedTotals?.tax ?? items.reduce((sum, item) => { const base = Number(item.quantity ?? 0) * Number(item.unit_price ?? 0) - Number(item.discount_amount ?? 0); return sum + base * Number(item.tax_rate ?? 0) / 100; }, 0));
  const total = Number(record?.data.total_amount ?? storedTotals?.total ?? subtotal - discount + tax);
  const paid = Number(record?.data.paid_amount ?? storedTotals?.paid ?? payments.reduce((sum, payment) => sum + Number(payment.amount ?? 0), 0));
  const change = Number(record?.data.change_amount ?? storedTotals?.change ?? Math.max(0, paid - total));
  const reference = String(record?.data.sale_number ?? record?.data.client_sale_number ?? `MOBILE-${syncUuid.slice(0, 8).toUpperCase()}`);
  const saleDate = String(record?.data.sale_date ?? record?.updatedAt ?? '');
  const displayDate = saleDate ? new Date(saleDate).toLocaleString() : 'Date unavailable';

  const receiptText = [
    bootstrap?.tenant.name ?? 'Sales receipt', reference,
    displayDate, '',
    ...items.map((item) => `${Number(item.quantity ?? 0)} × ${item.product_name ?? item.name ?? 'Item'} — ${currency}${formatAmount(Number(item.quantity ?? 0) * Number(item.unit_price ?? 0) - Number(item.discount_amount ?? 0))}`),
    '', `Subtotal: ${currency}${formatAmount(subtotal)}`, discount ? `Discount: -${currency}${formatAmount(discount)}` : '', tax ? `Tax: ${currency}${formatAmount(tax)}` : '',
    `Total: ${currency}${formatAmount(total)}`, `Paid: ${currency}${formatAmount(paid)}`, change ? `Change: ${currency}${formatAmount(change)}` : '',
    '', record?.syncStatus === 'synced' ? 'Synced with Ballie' : 'Provisional receipt — awaiting secure sync',
  ].filter(Boolean).join('\n');

  const refresh = async () => {
    setRefreshing(true);
    try { await sync(); await load(); }
    catch (error) { Alert.alert('Could not refresh', error instanceof Error ? error.message : 'Please try again.'); }
    finally { setRefreshing(false); }
  };

  if (!record) return <Screen><AppHeader back title="Receipt" subtitle="Loading saved sale" /><View style={styles.empty}><Text style={styles.emptyText}>This receipt is not available on this device.</Text></View></Screen>;

  return <Screen>
    <AppHeader back title="Receipt" subtitle={reference} action={<SyncStatusBadge status={record.syncStatus} />} />
    <View style={styles.hero}><View style={styles.check}><CheckCircle2 size={30} color={colors.secondary} /></View><Text style={styles.heroTitle}>Sale saved</Text><Text style={styles.heroText}>{record.syncStatus === 'synced' ? 'This sale has an official server record.' : 'This provisional receipt is safe on this device and will sync automatically.'}</Text></View>
    <View style={styles.card}><View style={styles.business}><CompanyLogo name={bootstrap?.tenant.name} logoUrl={bootstrap?.tenant.logo_url} size={60} radius={16} hideFallback style={styles.receiptLogo} /><Text style={styles.businessName}>{bootstrap?.tenant.name ?? 'Your business'}</Text><Text style={styles.reference}>{reference}</Text><Text style={styles.date}>{displayDate}</Text></View>
      <View style={styles.rule} />
      {items.length ? items.map((item, index) => <View key={`${item.product_name ?? item.name ?? 'item'}-${index}`} style={styles.line}><View style={styles.lineCopy}><Text style={styles.itemName}>{item.product_name ?? item.name ?? 'Item'}</Text><Text style={styles.itemMeta}>{Number(item.quantity ?? 0)} × {currency}{formatAmount(item.unit_price)}</Text></View><Text style={styles.lineAmount}>{currency}{formatAmount(Number(item.quantity ?? 0) * Number(item.unit_price ?? 0) - Number(item.discount_amount ?? 0))}</Text></View>) : <Text style={styles.itemMeta}>Item details will refresh after sync.</Text>}
      <View style={styles.rule} /><Summary label="Subtotal" value={`${currency}${formatAmount(subtotal)}`} />{discount > 0 ? <Summary label="Discount" value={`-${currency}${formatAmount(discount)}`} /> : null}{tax > 0 ? <Summary label="Tax" value={`${currency}${formatAmount(tax)}`} /> : null}<Summary label="Total" value={`${currency}${formatAmount(total)}`} total />
      <View style={styles.rule} /><Summary label="Paid" value={`${currency}${formatAmount(paid)}`} />{change > 0 ? <Summary label="Change" value={`${currency}${formatAmount(change)}`} /> : null}
    </View>
    <Button label="Share receipt" onPress={() => void Share.share({ title: `Receipt ${reference}`, message: receiptText })} />
    <Button label="Refresh sync status" variant="secondary" loading={refreshing} onPress={() => void refresh()} style={styles.secondaryButton} />
    <Button label="Done" variant="secondary" onPress={() => router.push('/(tabs)/sales')} style={styles.secondaryButton} />
    <View style={styles.hint}><RefreshCw size={14} color={colors.inkMuted} /><Text style={styles.hintText}>If a manager needs to review a rejected sale, it will appear in Sync Centre.</Text><Share2 size={14} color={colors.inkMuted} /></View>
  </Screen>;
}

function Summary({ label, value, total = false }: { label: string; value: string; total?: boolean }) {
  const { styles } = useThemedStyles(createStyles);
  return <View style={styles.summary}><Text style={[styles.summaryLabel, total && styles.totalLabel]}>{label}</Text><Text style={[styles.summaryValue, total && styles.totalValue]}>{value}</Text></View>;
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  hero: { alignItems: 'center', padding: 20, marginTop: 12, marginBottom: 14, borderRadius: radius.lg, backgroundColor: colors.secondarySoft },
  check: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center', borderRadius: 29, backgroundColor: colors.surface },
  heroTitle: { color: colors.ink, fontSize: 20, fontWeight: '900', marginTop: 10 },
  heroText: { color: colors.inkMuted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 5 },
  card: { padding: 18, marginBottom: 16, borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card },
  business: { alignItems: 'center' }, receiptLogo: { marginBottom: 10 }, businessName: { color: colors.ink, fontSize: 17, fontWeight: '900', textAlign: 'center' },
  reference: { color: colors.primary, fontSize: 13, fontWeight: '800', marginTop: 6 }, date: { color: colors.inkMuted, fontSize: 10, marginTop: 4 },
  rule: { height: 1, marginVertical: 14, backgroundColor: colors.border },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 11 }, lineCopy: { flex: 1 }, itemName: { color: colors.ink, fontSize: 12, fontWeight: '800' }, itemMeta: { color: colors.inkMuted, fontSize: 10, marginTop: 3 }, lineAmount: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }, summaryLabel: { color: colors.inkMuted, fontSize: 12 }, summaryValue: { color: colors.ink, fontSize: 12, fontWeight: '700' }, totalLabel: { color: colors.ink, fontSize: 15, fontWeight: '900' }, totalValue: { color: colors.primary, fontSize: 18, fontWeight: '900' },
  secondaryButton: { marginTop: 10 }, hint: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, marginTop: 14 }, hintText: { flex: 1, color: colors.inkMuted, fontSize: 10, lineHeight: 15, textAlign: 'center' },
  empty: { padding: 20, marginTop: 16, borderRadius: radius.md, backgroundColor: colors.surface }, emptyText: { color: colors.inkMuted, textAlign: 'center' },
});
