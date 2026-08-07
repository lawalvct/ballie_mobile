import { router, useLocalSearchParams } from 'expo-router';
import { Check, Minus, PackagePlus, UserRound } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { Screen } from '@/components/ui/Screen';
import { getRecord, listRecords, saveOfflineCreateOnlyRecord, type LocalRecord } from '@/database/repository';
import { cacheAndSharePdf, recordInvoicePayment, requestInvoicePdf } from '@/api/document-exports';
import { getApiErrorMessage } from '@/api/client';
import { sessionScopeKey } from '@/database/scope';
import { documentConfigs, isDocumentKind, lineTotal, type DocumentKind, type DraftLine } from '@/features/documents/document-config';
import { entityName } from '@/features/entities/entity-config';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

function dateOnly(date: Date): string { return date.toISOString().slice(0, 10); }

export function DocumentComposerScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ kind: string; syncUuid?: string }>();
  const kind: DocumentKind = isDocumentKind(params.kind ?? '') ? params.kind as DocumentKind : 'invoices';
  const config = documentConfigs[kind];
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const [record, setRecord] = useState<LocalRecord | null>(null);
  const [customers, setCustomers] = useState<LocalRecord[]>([]);
  const [products, setProducts] = useState<LocalRecord[]>([]);
  const [ledgerAccounts, setLedgerAccounts] = useState<LocalRecord[]>([]);
  const [customerUuid, setCustomerUuid] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [documentDate, setDocumentDate] = useState(dateOnly(new Date()));
  const [subject, setSubject] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [paymentDate, setPaymentDate] = useState(dateOnly(new Date()));
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentAccountId, setPaymentAccountId] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const canPush = bootstrap?.sync.pushable_tables.includes(config.table) === true;
  const canEdit = canPush && record?.syncStatus !== 'synced';
  const canRecordPayment = kind === 'invoices' && record?.syncStatus === 'synced' && record.data.status === 'posted' && Boolean(record.serverId) && bootstrap?.permissions.includes('accounting.payments.manage') === true;
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';

  useEffect(() => {
    if (!scopeKey) return;
    void Promise.all([listRecords(scopeKey, 'customers', '', 200), listRecords(scopeKey, 'products', '', 500), listRecords(scopeKey, 'ledger_accounts', '', 500)]).then(([customerRows, productRows, accountRows]) => { setCustomers(customerRows); setProducts(productRows); setLedgerAccounts(accountRows.filter((item) => item.data.is_active !== false && item.data.account_type === 'asset')); });
    if (!params.syncUuid) return;
    void getRecord(scopeKey, config.table, params.syncUuid).then((found) => {
      setRecord(found);
      if (!found) return;
      setCustomerUuid(String(found.data.customer_sync_uuid ?? ''));
      setDocumentDate(String(found.data.voucher_date ?? found.data.quotation_date ?? dateOnly(new Date())).slice(0, 10));
      setSubject(String(found.data.subject ?? ''));
      setNotes(String(found.data.narration ?? found.data.notes ?? ''));
      setPaymentAmount(String(found.data.balance_due ?? found.data.total_amount ?? ''));
      const rawLines = Array.isArray(found.data.items) ? found.data.items as Record<string, unknown>[] : [];
      setLines(rawLines.map((item) => ({
        productSyncUuid: String(item.product_sync_uuid ?? ''), name: String(item.name ?? item.description ?? 'Product'),
        quantity: String(item.quantity ?? 1), rate: String(item.rate ?? 0), discount: String(item.discount ?? 0),
      })));
    });
  }, [config.table, params.syncUuid, scopeKey]);

  const selectedCustomer = customers.find((customer) => customer.syncUuid === customerUuid);
  const resolvedLineName = (line: DraftLine) => entityName('products', products.find((product) => product.syncUuid === line.productSyncUuid)?.data ?? { name: line.name });
  const total = useMemo(() => lines.reduce((sum, line) => sum + lineTotal(line), 0), [lines]);
  const addProduct = (product: LocalRecord) => setLines((current) => {
    const existing = current.find((line) => line.productSyncUuid === product.syncUuid);
    if (existing) return current.map((line) => line.productSyncUuid === product.syncUuid ? { ...line, quantity: String(Number(line.quantity || 0) + 1) } : line);
    return [...current, { productSyncUuid: product.syncUuid, name: entityName('products', product.data), quantity: '1', rate: String(product.data.sales_rate ?? product.data.selling_price ?? product.data.mrp ?? 0), discount: '0' }];
  });
  const changeLine = (index: number, key: 'quantity' | 'rate' | 'discount', value: string) => setLines((current) => current.map((line, position) => position === index ? { ...line, [key]: value } : line));

  const save = async () => {
    if (!scopeKey || !canEdit) return;
    if (!customerUuid) { Alert.alert('Choose a customer', `A customer is required for this ${config.singular}.`); return; }
    if (!lines.length) { Alert.alert('Add an item', `Add at least one product to this ${config.singular}.`); return; }
    if (lines.some((line) => Number(line.quantity) <= 0 || Number(line.rate) < 0)) { Alert.alert('Check item values', 'Each line needs a positive quantity and a valid rate.'); return; }
    const clientNumber = record?.data.client_voucher_number ?? record?.data.client_quotation_number ?? `MOB-${Date.now().toString(36).toUpperCase()}`;
    const items = lines.map((line) => ({ product_sync_uuid: line.productSyncUuid, description: line.name, quantity: Number(line.quantity), rate: Number(line.rate), discount: Number(line.discount || 0), ...(kind === 'invoices' ? { vat_rate: 0 } : { tax: 0, is_tax_inclusive: false }) }));
    const payload: Record<string, unknown> = kind === 'invoices'
      ? { voucher_type_code: 'SV', voucher_date: documentDate, customer_sync_uuid: customerUuid, narration: notes || null, items, status: 'draft', client_voucher_number: clientNumber }
      : { quotation_date: documentDate, customer_sync_uuid: customerUuid, subject: subject || null, notes: notes || null, items, vat_enabled: false, client_quotation_number: clientNumber };
    setSaving(true);
    try {
      await saveOfflineCreateOnlyRecord({ scopeKey, table: config.table, data: payload, syncUuid: record?.syncUuid });
      router.back();
      void sync();
    } catch (error) {
      Alert.alert('Could not save', error instanceof Error ? error.message : 'Please try again.');
    } finally { setSaving(false); }
  };

  const shareInvoicePdf = async () => {
    if (!session || !scopeKey || !record || kind !== 'invoices') return;
    setExporting(true);
    try {
      const document = await requestInvoicePdf({ tenantSlug: session.tenant.slug, scopeKey, invoiceSyncUuid: record.syncUuid });
      await cacheAndSharePdf(document);
    } catch (error) { Alert.alert('Could not share invoice', getApiErrorMessage(error)); }
    finally { setExporting(false); }
  };

  const submitPayment = async () => {
    if (!session || !record?.serverId || !canRecordPayment) return;
    const account = ledgerAccounts.find((item) => item.syncUuid === paymentAccountId);
    const amount = Number(paymentAmount);
    if (!account?.serverId || !Number.isFinite(amount) || amount <= 0) { Alert.alert('Complete payment details', 'Choose a cash or bank account and enter a valid amount.'); return; }
    setRecordingPayment(true);
    try {
      const result = await recordInvoicePayment({ tenantSlug: session.tenant.slug, invoiceServerId: record.serverId, date: paymentDate, amount, bankAccountId: Number(account.serverId), reference: paymentReference.trim() || null, notes: paymentNotes.trim() || null });
      Alert.alert('Payment recorded', result.message);
      setPaymentAmount(''); setPaymentReference(''); setPaymentNotes('');
      void sync();
    } catch (error) { Alert.alert('Could not record payment', getApiErrorMessage(error)); }
    finally { setRecordingPayment(false); }
  };

  return (
    <Screen contentContainerStyle={styles.content}>
      <AppHeader back title={`${record ? 'Review' : 'New'} ${config.singular}`} subtitle={record ? String(record.data.voucher_number ?? record.data.quotation_number ?? record.data.client_voucher_number ?? record.data.client_quotation_number ?? 'Mobile draft') : 'Offline-safe draft'} action={record ? <SyncStatusBadge status={record.syncStatus} /> : undefined} />
      {!canEdit ? <View style={styles.notice}><Text style={styles.noticeText}>{canPush ? 'This document has synced and is read-only offline. Use the web application for posting or amendments.' : 'Your current role cannot create this document.'}</Text></View> : null}

      <Text style={styles.section}>Customer</Text>
      {selectedCustomer ? <Pressable disabled={!canEdit} onPress={() => setCustomerUuid('')} style={styles.selected}><View style={styles.selectedIcon}><Check size={18} color={colors.secondary} /></View><View style={styles.flex}><Text style={styles.itemTitle}>{entityName('customers', selectedCustomer.data)}</Text><Text style={styles.itemMeta}>{String(selectedCustomer.data.email ?? selectedCustomer.data.phone ?? 'Customer')}</Text></View>{canEdit ? <Text style={styles.change}>Change</Text> : null}</Pressable> : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choices}>
          {customers.map((customer) => <Pressable key={customer.syncUuid} onPress={() => setCustomerUuid(customer.syncUuid)} style={styles.choice}><UserRound size={18} color={colors.primary} /><Text numberOfLines={1} style={styles.choiceText}>{entityName('customers', customer.data)}</Text></Pressable>)}
        </ScrollView>
      )}

      <Text style={styles.section}>Details</Text>
      <View style={styles.card}>
        <FormField label="Date (YYYY-MM-DD)" value={documentDate} onChangeText={setDocumentDate} editable={canEdit} />
        {kind === 'quotations' ? <FormField label="Subject" value={subject} onChangeText={setSubject} editable={canEdit} /> : null}
        <FormField label="Notes" value={notes} onChangeText={setNotes} multiline editable={canEdit} />
      </View>

      <Text style={styles.section}>Items</Text>
      {lines.map((line, index) => <View key={`${line.productSyncUuid}-${index}`} style={styles.line}>
        <View style={styles.lineHeader}><Text numberOfLines={1} style={styles.lineTitle}>{resolvedLineName(line)}</Text>{canEdit ? <Pressable onPress={() => setLines((current) => current.filter((_, position) => position !== index))} hitSlop={10}><Minus size={19} color={colors.danger} /></Pressable> : null}</View>
        <View style={styles.lineFields}><FormField label="Qty" value={line.quantity} onChangeText={(value) => changeLine(index, 'quantity', value)} keyboardType="decimal-pad" editable={canEdit} style={styles.smallInput} /><FormField label="Rate" value={line.rate} onChangeText={(value) => changeLine(index, 'rate', value)} keyboardType="decimal-pad" editable={canEdit} style={styles.smallInput} /><FormField label="Discount" value={line.discount} onChangeText={(value) => changeLine(index, 'discount', value)} keyboardType="decimal-pad" editable={canEdit} style={styles.smallInput} /></View>
        <Text style={styles.lineTotal}>{currency}{lineTotal(line).toLocaleString()}</Text>
      </View>)}
      {canEdit ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choices}>
        {products.map((product) => <Pressable key={product.syncUuid} onPress={() => addProduct(product)} style={styles.productChoice}><PackagePlus size={18} color={colors.primary} /><View><Text numberOfLines={1} style={styles.choiceText}>{entityName('products', product.data)}</Text><Text style={styles.itemMeta}>{currency}{Number(product.data.sales_rate ?? product.data.selling_price ?? 0).toLocaleString()}</Text></View></Pressable>)}
        {!products.length ? <Text style={styles.hint}>Sync or add products before creating a document.</Text> : null}
      </ScrollView> : null}

      <View style={styles.totalCard}><Text style={styles.totalLabel}>Total</Text><Text style={styles.totalValue}>{currency}{total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text></View>
      {canEdit ? <Button label={record ? 'Save draft changes' : `Save ${config.singular}`} loading={saving} disabled={!customers.length || !products.length} onPress={() => void save()} /> : null}
      {record?.syncStatus === 'synced' && kind === 'invoices' ? <Button label="Share official invoice PDF" variant="secondary" loading={exporting} onPress={() => void shareInvoicePdf()} style={styles.exportButton} /> : null}
      {canRecordPayment ? <View style={styles.paymentCard}><Text style={styles.section}>Record payment</Text><Text style={styles.paymentHelp}>Online only. The server creates and posts the official receipt voucher.</Text><FormField label="Payment date" value={paymentDate} onChangeText={setPaymentDate} placeholder="YYYY-MM-DD" /><FormField label="Amount" value={paymentAmount} onChangeText={setPaymentAmount} keyboardType="decimal-pad" /><Text style={styles.paymentLabel}>Cash or bank account</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choices}>{ledgerAccounts.map((account) => <Pressable key={account.syncUuid} onPress={() => setPaymentAccountId(account.syncUuid)} style={[styles.accountChoice, paymentAccountId === account.syncUuid && styles.accountSelected]}><Text numberOfLines={1} style={styles.choiceText}>{String(account.data.name ?? account.data.code ?? 'Account')}</Text></Pressable>)}</ScrollView><FormField label="Reference (optional)" value={paymentReference} onChangeText={setPaymentReference} /><FormField label="Notes (optional)" value={paymentNotes} onChangeText={setPaymentNotes} multiline /><Button label="Record payment online" loading={recordingPayment} onPress={() => void submitPayment()} /></View> : null}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  content: { paddingBottom: 50 }, section: { color: colors.ink, fontSize: 16, fontWeight: '800', marginTop: 20, marginBottom: 10 }, notice: { padding: 12, marginTop: 8, borderRadius: radius.md, backgroundColor: colors.warningSoft }, noticeText: { color: colors.warningInk, fontSize: 12, lineHeight: 18 },
  flex: { flex: 1 }, selected: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 14, borderRadius: radius.md, borderWidth: 1, borderColor: '#BDEDDC', backgroundColor: colors.secondarySoft }, selectedIcon: { width: 35, height: 35, borderRadius: 12, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }, itemTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' }, itemMeta: { color: colors.inkMuted, fontSize: 11, marginTop: 3 }, change: { color: colors.primary, fontSize: 12, fontWeight: '800' },
  choices: { gap: 10, paddingBottom: 4 }, choice: { width: 150, minHeight: 58, padding: 12, gap: 8, borderRadius: radius.md, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', ...shadow.card }, productChoice: { width: 190, minHeight: 64, padding: 12, gap: 10, borderRadius: radius.md, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center' }, choiceText: { color: colors.ink, fontSize: 12, fontWeight: '700', maxWidth: 135 }, hint: { color: colors.inkMuted, fontSize: 12, paddingVertical: 10 },
  card: { padding: 16, paddingBottom: 2, borderRadius: radius.lg, backgroundColor: colors.surface }, line: { padding: 15, marginBottom: 10, borderRadius: radius.md, backgroundColor: colors.surface, ...shadow.card }, lineHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, lineTitle: { flex: 1, color: colors.ink, fontSize: 14, fontWeight: '800' }, lineFields: { flexDirection: 'row', gap: 8, marginTop: 10 }, smallInput: { minWidth: 0 }, lineTotal: { color: colors.primary, fontWeight: '800', textAlign: 'right', marginTop: -8 },
  totalCard: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 18, marginVertical: 18, borderRadius: radius.md, backgroundColor: colors.primarySoft }, totalLabel: { color: colors.primaryDark, fontSize: 14, fontWeight: '700' }, totalValue: { color: colors.primaryDark, fontSize: 21, fontWeight: '900' }, exportButton: { marginTop: 10 }, paymentCard: { padding: 16, marginTop: 14, borderRadius: radius.lg, backgroundColor: colors.surface }, paymentHelp: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: -4, marginBottom: 12 }, paymentLabel: { color: colors.ink, fontSize: 12, fontWeight: '700', marginBottom: 8 }, accountChoice: { maxWidth: 170, paddingHorizontal: 13, paddingVertical: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, backgroundColor: colors.canvas }, accountSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
});
