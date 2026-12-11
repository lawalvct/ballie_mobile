import { apiClient, getApiErrorMessage, tenantApiPath } from '@/api/client';
import {
  currencyPrecision,
  savedDocumentCurrency,
  type DocumentCurrencySnapshot,
} from './document-currency';
import * as Crypto from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  cacheAndSharePdf,
  recordInvoicePayment,
  previewInvoicePayment,
  requestInvoicePdf,
} from '@/api/document-exports';
import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AmountField } from '@/components/ui/AmountField';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { DateField } from '@/components/ui/DateField';
import { FormField } from '@/components/ui/FormField';
import { Screen } from '@/components/ui/Screen';
import { goBack } from '@/navigation/go-back';
import {
  getRecord,
  listOutbox,
  listRecords,
  retryFailedOutbox,
  saveOfflineCreateOnlyRecord,
  saveOfflineRecord,
  type LocalRecord,
} from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import {
  buildInvoiceSyncPayload,
  calculateInvoiceTotals,
  classifyInvoiceVoucherType,
  filterInvoiceVoucherTypes,
  localCalendarDate,
  parseFiniteDecimal,
  sortInvoiceVoucherTypesForDisplay,
  type InvoiceDraftIssue,
  type InvoiceDraftInput,
  type InvoiceLedgerAdjustmentDraft,
  type InvoiceLineDraft,
  type InvoicePartyKind,
  type InvoiceTaxRate,
  type InvoiceVatAppliesTo,
  type InvoiceVoucherType,
} from '@/features/documents/invoice-draft';
import {
  deleteInvoiceDraft,
  getInvoiceDraft,
  saveInvoiceDraft,
} from '@/features/documents/invoice-draft-repository';
import {
  canCreateMobileParty,
  canCreateMobileInvoice,
  canManageMobileInvoicePayments,
  canPostMobileInvoice,
} from '@/features/documents/invoice-permissions';
import {
  loadInvoiceReferenceCatalog,
  resetInvoiceReferencePullState,
  resetInvoiceTaxRatePullState,
  type InvoiceReferenceCatalog,
} from '@/features/documents/invoice-reference-catalog';
import { recordName } from '@/features/records/record-config';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { toCalendarDate } from '@/utils/calendar-date';

type SelectorKind = 'party' | 'product' | 'adjustment' | null;

type AdjustmentDraft = InvoiceLedgerAdjustmentDraft & {
  key: string;
  accountName: string;
};

type StoredComposerDraft = Record<string, unknown> & {
  voucherTypeId: string;
  invoiceDate: string;
  dueDate: string;
  transactionCurrencyCode?: string;
  currencyRate?: DocumentCurrencySnapshot | null;
  partySyncUuid: string;
  referenceNumber: string;
  narration: string;
  termsAndConditions: string;
  notes: string;
  provisionalNumber: string;
  partyKind: InvoicePartyKind | null;
  partyName: string;
  partyEmail: string;
  partyPhone: string;
  partyAddress: string;
  voucherTypeName: string;
  lines: InvoiceLineDraft[];
  adjustments: AdjustmentDraft[];
  vatEnabled: boolean;
  vatAppliesTo: InvoiceVatAppliesTo;
  taxRateId: string;
  taxRate: InvoiceTaxRate | null;
};

type QuickParty = { firstName: string; companyName: string; email: string; phone: string };

const emptyQuickParty: QuickParty = { firstName: '', companyName: '', email: '', phone: '' };

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function provisionalNumber(): string {
  return `MOB-${Date.now().toString(36).toUpperCase()}-${Crypto.randomUUID().slice(0, 4).toUpperCase()}`;
}

function recordType(record: LocalRecord): InvoiceVoucherType {
  return record.data as InvoiceVoucherType;
}

function recordTaxRate(record: LocalRecord): InvoiceTaxRate {
  return record.data as InvoiceTaxRate;
}

function taxRateIsEffective(rate: InvoiceTaxRate, date: string): boolean {
  const from = toCalendarDate(rate.effective_from);
  const to = toCalendarDate(rate.effective_to);
  return (!from || from <= date) && (!to || to >= date);
}

function taxRateAppliesToParty(rate: InvoiceTaxRate, partyKind: InvoicePartyKind | null): boolean {
  if (!partyKind) return false;
  const direction = partyKind === 'vendor' ? 'purchases' : 'sales';
  return rate.applies_to === 'both' || rate.applies_to === direction;
}

function selectableInvoiceVoucherTypes(rows: LocalRecord[]): LocalRecord[] {
  const allTypes = rows.map(recordType);
  const invoiceTypes = sortInvoiceVoucherTypesForDisplay(filterInvoiceVoucherTypes(allTypes));
  const displayOrder = new Map(invoiceTypes.map((type, index) => [type, index] as const));

  return rows
    .filter((row) => {
      const data = recordType(row);
      return (
        data.id != null &&
        row.data.is_active !== false &&
        row.data.is_selectable !== false &&
        invoiceTypes.includes(data)
      );
    })
    .sort(
      (left, right) =>
        (displayOrder.get(recordType(left)) ?? Number.MAX_SAFE_INTEGER) -
        (displayOrder.get(recordType(right)) ?? Number.MAX_SAFE_INTEGER),
    );
}

function preferredVoucherTypeId(rows: LocalRecord[], preferredCode?: string): string {
  const allTypes = rows.map(recordType);
  const selectableRows = selectableInvoiceVoucherTypes(rows);
  const preferred = String(preferredCode ?? '')
    .trim()
    .toUpperCase();
  const selected =
    selectableRows.find((row) => String(row.data.code ?? '').toUpperCase() === preferred) ??
    selectableRows.find((row) => String(row.data.code ?? '').toUpperCase() === 'SV') ??
    selectableRows.find(
      (row) => classifyInvoiceVoucherType(recordType(row), allTypes).rootCode === 'SV',
    ) ??
    selectableRows[0];
  return selected ? String(selected.data.id ?? selected.serverId ?? '') : '';
}

const INVOICE_LIST_HREF = '/documents/invoices' as const;

function confirmPossibleDuplicate(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      'Possible duplicate invoice',
      message,
      [
        { text: 'Review', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Continue', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

export function InvoiceComposerScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{
    syncUuid?: string;
    draftUuid?: string;
    voucherTypeCode?: string;
  }>();
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const syncState = useSyncStore((state) => state.status);
  const lastSyncedAt = useSyncStore((state) => state.lastSyncedAt);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const invoiceAccess = {
    sessionRole: session?.user.role,
    bootstrapRole: bootstrap?.user.role,
    permissions: bootstrap?.permissions,
    pushableTables: bootstrap?.sync.pushable_tables,
  };
  const canPushInvoices = canCreateMobileInvoice(invoiceAccess);
  const canPostInvoices = canPostMobileInvoice(invoiceAccess);
  const baseCurrency =
    bootstrap?.tenant.multi_currency?.base_currency_code ??
    bootstrap?.tenant.currency_code ??
    bootstrap?.tenant.currency?.code ??
    'NGN';
  const [currencyCode, setCurrencyCode] = useState(baseCurrency);
  const [currencyRate, setCurrencyRate] = useState<DocumentCurrencySnapshot | null>(null);
  const [currencyError, setCurrencyError] = useState<string | null>(null);
  const currency = currencyCode + ' ';

  const [loading, setLoading] = useState(true);
  const [recordMissing, setRecordMissing] = useState(false);
  const [record, setRecord] = useState<LocalRecord | null>(null);
  const [voucherTypes, setVoucherTypes] = useState<LocalRecord[]>([]);
  const [customers, setCustomers] = useState<LocalRecord[]>([]);
  const [vendors, setVendors] = useState<LocalRecord[]>([]);
  const [products, setProducts] = useState<LocalRecord[]>([]);
  const [ledgerAccounts, setLedgerAccounts] = useState<LocalRecord[]>([]);
  const [taxRates, setTaxRates] = useState<LocalRecord[]>([]);

  const [workingDraftUuid, setWorkingDraftUuid] = useState(params.draftUuid ?? Crypto.randomUUID());
  const [draftTouched, setDraftTouched] = useState(false);
  const [autosaveState, setAutosaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [voucherTypeId, setVoucherTypeId] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(localCalendarDate());
  const [dueDate, setDueDate] = useState('');
  const [partySyncUuid, setPartySyncUuid] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [narration, setNarration] = useState('');
  const [termsAndConditions, setTermsAndConditions] = useState('');
  const [notes, setNotes] = useState('');
  const [termsAndNotesExpanded, setTermsAndNotesExpanded] = useState(false);
  const [lines, setLines] = useState<InvoiceLineDraft[]>([]);
  const [adjustments, setAdjustments] = useState<AdjustmentDraft[]>([]);
  const [vatEnabled, setVatEnabled] = useState(false);
  const [vatAppliesTo, setVatAppliesTo] = useState<InvoiceVatAppliesTo>('items_only');
  const [taxRateId, setTaxRateId] = useState('');
  const [fallbackTaxRate, setFallbackTaxRate] = useState<InvoiceTaxRate | null>(null);
  const [clientNumber, setClientNumber] = useState(provisionalNumber);
  const [issues, setIssues] = useState<InvoiceDraftIssue[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [selector, setSelector] = useState<SelectorKind>(null);
  const [selectorSearch, setSelectorSearch] = useState('');
  const [showQuickParty, setShowQuickParty] = useState(false);
  const [quickParty, setQuickParty] = useState<QuickParty>(emptyQuickParty);
  const [savingParty, setSavingParty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshingReferences, setRefreshingReferences] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [preparingPreview, setPreparingPreview] = useState(false);
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [paymentDate, setPaymentDate] = useState(localCalendarDate());
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentAccountAmount, setPaymentAccountAmount] = useState('');
  const [paymentFee, setPaymentFee] = useState('0');
  const [paymentKey, setPaymentKey] = useState(() => Crypto.randomUUID());
  const [paymentAccountId, setPaymentAccountId] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');

  const touch = () => {
    setDraftTouched(true);
    setAutosaveState('idle');
    if (issues.length) setIssues([]);
  };

  const applyReferenceCatalog = useCallback(
    (catalog: InvoiceReferenceCatalog) => {
      setVoucherTypes(catalog.voucherTypes);
      setCustomers(catalog.customers);
      setVendors(catalog.vendors);
      setProducts(catalog.products);
      setLedgerAccounts(catalog.ledgerAccounts);
      setTaxRates(catalog.taxRates);
      setVoucherTypeId(
        (current) =>
          current || preferredVoucherTypeId(catalog.voucherTypes, params.voucherTypeCode),
      );
    },
    [params.voucherTypeCode],
  );

  const reloadReferenceCatalog = useCallback(async (): Promise<number> => {
    if (!scopeKey) return 0;
    const catalog = await loadInvoiceReferenceCatalog(scopeKey);
    applyReferenceCatalog(catalog);
    return selectableInvoiceVoucherTypes(catalog.voucherTypes).length;
  }, [applyReferenceCatalog, scopeKey]);

  useEffect(() => {
    if (!scopeKey) return;
    let active = true;
    void (async () => {
      const [
        typeRows,
        customerRows,
        vendorRows,
        productRows,
        accountRows,
        taxRateRows,
        found,
        draft,
        outbox,
      ] = await Promise.all([
        listRecords(scopeKey, 'voucher_types', '', 500),
        listRecords(scopeKey, 'customers', '', 5000),
        listRecords(scopeKey, 'vendors', '', 5000),
        listRecords(scopeKey, 'products', '', 5000),
        listRecords(scopeKey, 'ledger_accounts', '', 3000),
        listRecords(scopeKey, 'tax_rates', '', 500),
        params.syncUuid ? getRecord(scopeKey, 'vouchers', params.syncUuid) : Promise.resolve(null),
        !params.syncUuid && params.draftUuid
          ? getInvoiceDraft<StoredComposerDraft>(scopeKey, params.draftUuid)
          : Promise.resolve(null),
        listOutbox(scopeKey),
      ]);
      if (!active) return;
      setVoucherTypes(typeRows);
      setCustomers(customerRows);
      setVendors(vendorRows);
      setProducts(productRows);
      setLedgerAccounts(accountRows.filter((item) => item.data.is_active !== false));
      setTaxRates(taxRateRows.filter((item) => item.data.is_active !== false));
      setRecord(found);
      setRecordMissing(Boolean(params.syncUuid && !found));
      setSyncError(
        outbox.find((item) => item.table === 'vouchers' && item.syncUuid === params.syncUuid)
          ?.error ?? null,
      );

      const allTypeData = typeRows.map(recordType);
      const invoiceTypeData = filterInvoiceVoucherTypes(allTypeData);
      const defaultType =
        invoiceTypeData.find(
          (type) =>
            String(type.code ?? '').toUpperCase() ===
            String(params.voucherTypeCode ?? '').toUpperCase(),
        ) ??
        invoiceTypeData.find((type) => String(type.code ?? '').toUpperCase() === 'SV') ??
        invoiceTypeData.find(
          (type) => classifyInvoiceVoucherType(type, allTypeData).rootCode === 'SV',
        ) ??
        invoiceTypeData[0];

      if (found) {
        const data = found.data;
        setCurrencyCode(savedDocumentCurrency(data, baseCurrency));
        setCurrencyRate(asObject(data.currency_snapshot) as DocumentCurrencySnapshot | null);
        const metadata = asObject(data.meta_data);
        const customFields = asObject(metadata?.invoice_custom_fields);
        const mobileParty = asObject(metadata?.mobile_party);
        const taxSnapshot = asObject(metadata?.tax);
        const sourceSnapshot = asObject(data.source_invoice_snapshot);
        const rawItems = Array.isArray(sourceSnapshot?.items)
          ? (sourceSnapshot.items as Record<string, unknown>[])
          : Array.isArray(data.items)
            ? (data.items as Record<string, unknown>[])
            : Array.isArray(metadata?.inventory_items)
              ? (metadata.inventory_items as Record<string, unknown>[])
              : [];
        const rawAdjustments = Array.isArray(sourceSnapshot?.additional_ledger_adjustments)
          ? (sourceSnapshot.additional_ledger_adjustments as Record<string, unknown>[])
          : Array.isArray(data.additional_ledger_accounts)
            ? (data.additional_ledger_accounts as Record<string, unknown>[])
            : Array.isArray(metadata?.additional_ledger_accounts)
              ? (metadata.additional_ledger_accounts as Record<string, unknown>[])
              : [];
        const hydratedLines = rawItems.map((item) => {
          const product = productRows.find(
            (candidate) =>
              candidate.syncUuid === item.product_sync_uuid ||
              candidate.serverId === String(item.product_id ?? ''),
          );
          return {
            productSyncUuid: String(item.product_sync_uuid ?? product?.syncUuid ?? ''),
            name: String(
              item.name ?? item.product_name ?? product?.data.name ?? item.description ?? 'Item',
            ),
            description: String(item.description ?? item.product_name ?? product?.data.name ?? ''),
            quantity: String(item.quantity ?? 1),
            rate: String(item.transaction_rate ?? item.rate ?? 0),
            discount: String(item.discount ?? item.discount_amount ?? 0),
            vatRate: String(item.vat_rate ?? item.tax_percentage ?? 0),
          } satisfies InvoiceLineDraft;
        });
        const hydratedAdjustments = rawAdjustments
          .filter(
            (item) =>
              !String(item.narration ?? '')
                .trim()
                .toLocaleUpperCase()
                .startsWith('VAT @'),
          )
          .map((item) => {
            const account = accountRows.find(
              (candidate) => candidate.serverId === String(item.ledger_account_id ?? ''),
            );
            return {
              key: Crypto.randomUUID(),
              ledgerAccountId: String(item.ledger_account_id ?? account?.serverId ?? ''),
              accountName: String(account?.data.name ?? item.account_name ?? 'Ledger adjustment'),
              amount: String(item.amount ?? 0),
              narration: String(item.narration ?? ''),
            } satisfies AdjustmentDraft;
          });
        setVoucherTypeId(String(data.voucher_type_id ?? defaultType?.id ?? ''));
        setInvoiceDate(toCalendarDate(data.voucher_date ?? localCalendarDate()));
        setDueDate(toCalendarDate(data.due_date));
        setPartySyncUuid(
          String(data.customer_sync_uuid ?? data.vendor_sync_uuid ?? mobileParty?.sync_uuid ?? ''),
        );
        setReferenceNumber(String(data.reference_number ?? ''));
        setNarration(String(data.narration ?? ''));
        setTermsAndConditions(
          String(data.terms_and_conditions ?? customFields?.terms_and_conditions ?? ''),
        );
        setNotes(String(data.notes ?? customFields?.notes ?? ''));
        setLines(hydratedLines);
        setAdjustments(hydratedAdjustments);
        setVatEnabled(Boolean(data.vat_enabled ?? taxSnapshot));
        setVatAppliesTo(
          (data.vat_applies_to ?? taxSnapshot?.vat_applies_to) === 'items_and_charges'
            ? 'items_and_charges'
            : 'items_only',
        );
        setTaxRateId(String(data.tax_rate_id ?? taxSnapshot?.tax_rate_id ?? ''));
        if (taxSnapshot) setFallbackTaxRate(taxSnapshot as InvoiceTaxRate);
        setClientNumber(
          String(data.client_voucher_number ?? data.voucher_number ?? provisionalNumber()),
        );
        setPaymentAmount(
          String(data.balance_due ?? data.transaction_total_amount ?? data.total_amount ?? ''),
        );
      } else if (draft) {
        const saved = draft.payload;
        setCurrencyCode(saved.transactionCurrencyCode ?? baseCurrency);
        setCurrencyRate(saved.currencyRate ?? null);
        setWorkingDraftUuid(draft.draftUuid);
        setVoucherTypeId(String(saved.voucherTypeId ?? defaultType?.id ?? ''));
        setInvoiceDate(String(saved.invoiceDate ?? localCalendarDate()));
        setDueDate(String(saved.dueDate ?? ''));
        setPartySyncUuid(String(saved.partySyncUuid ?? ''));
        setReferenceNumber(String(saved.referenceNumber ?? ''));
        setNarration(String(saved.narration ?? ''));
        setTermsAndConditions(String(saved.termsAndConditions ?? ''));
        setNotes(String(saved.notes ?? ''));
        setLines(Array.isArray(saved.lines) ? saved.lines : []);
        setAdjustments(Array.isArray(saved.adjustments) ? saved.adjustments : []);
        setVatEnabled(saved.vatEnabled === true);
        setVatAppliesTo(
          saved.vatAppliesTo === 'items_and_charges' ? 'items_and_charges' : 'items_only',
        );
        setTaxRateId(String(saved.taxRateId ?? saved.taxRate?.id ?? ''));
        setFallbackTaxRate(saved.taxRate ?? null);
        setClientNumber(String(saved.provisionalNumber ?? provisionalNumber()));
        setAutosaveState('saved');
      } else {
        setVoucherTypeId(String(defaultType?.id ?? ''));
      }
      setLoading(false);
    })().catch((error: unknown) => {
      if (!active) return;
      setLoading(false);
      Alert.alert(
        'Invoice unavailable',
        error instanceof Error ? error.message : 'Local invoice data could not be loaded.',
      );
    });
    return () => {
      active = false;
    };
  }, [baseCurrency, params.draftUuid, params.syncUuid, params.voucherTypeCode, scopeKey]);

  // The app-wide sync can finish after this screen's first local read. Reload
  // the catalog when that happens so a fresh install does not stay empty until
  // the user leaves and reopens the editor.
  useEffect(() => {
    if (loading || !scopeKey || !lastSyncedAt) return;
    let active = true;
    void loadInvoiceReferenceCatalog(scopeKey)
      .then((catalog) => {
        if (active) applyReferenceCatalog(catalog);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [applyReferenceCatalog, lastSyncedAt, loading, scopeKey]);

  const recoverReferenceCatalog = async () => {
    if (!scopeKey || refreshingReferences) return;
    setRefreshingReferences(true);
    try {
      // If the automatic sync is already running, let it finish before
      // resetting cursors and starting the deliberate full reference pull.
      if (useSyncStore.getState().status === 'syncing') await sync();
      await resetInvoiceReferencePullState(scopeKey);
      await sync();
      const availableTypeCount = await reloadReferenceCatalog();
      if (availableTypeCount === 0) {
        const currentSync = useSyncStore.getState();
        Alert.alert(
          currentSync.status === 'offline' ? 'You are offline' : 'Invoice types unavailable',
          currentSync.error ??
            (currentSync.status === 'offline'
              ? 'Reconnect and tap Refresh invoice types again.'
              : 'The server returned no active sales or purchase invoice types for this company.'),
        );
      }
    } catch (error) {
      Alert.alert(
        'Could not refresh invoice types',
        error instanceof Error ? error.message : 'Please try again when you are online.',
      );
    } finally {
      setRefreshingReferences(false);
    }
  };

  const allVoucherTypeData = useMemo(() => voucherTypes.map(recordType), [voucherTypes]);
  const invoiceVoucherTypes = useMemo(
    () => selectableInvoiceVoucherTypes(voucherTypes),
    [voucherTypes],
  );
  const selectedVoucherTypeRow =
    voucherTypes.find((row) => String(row.data.id ?? row.serverId ?? '') === voucherTypeId) ?? null;
  const classification = classifyInvoiceVoucherType(
    selectedVoucherTypeRow ? recordType(selectedVoucherTypeRow) : null,
    allVoucherTypeData,
  );
  const partyKind = classification.partyKind;
  const applicableTaxRates = useMemo(
    () =>
      taxRates
        .filter((row) => {
          const rate = recordTaxRate(row);
          return (
            rate.is_active !== false &&
            taxRateAppliesToParty(rate, partyKind) &&
            taxRateIsEffective(rate, invoiceDate)
          );
        })
        .sort(
          (left, right) =>
            Number(recordTaxRate(right).is_default) - Number(recordTaxRate(left).is_default),
        ),
    [invoiceDate, partyKind, taxRates],
  );
  const matchedTaxRateRow =
    applicableTaxRates.find((row) => String(row.data.id ?? row.serverId ?? '') === taxRateId) ??
    null;
  const preferredTaxRateRow =
    applicableTaxRates.find((row) => recordTaxRate(row).is_default) ??
    applicableTaxRates[0] ??
    null;
  const selectedTaxRateRow = matchedTaxRateRow ?? (fallbackTaxRate ? null : preferredTaxRateRow);
  const selectedTaxRate = selectedTaxRateRow
    ? recordTaxRate(selectedTaxRateRow)
    : (fallbackTaxRate ?? (preferredTaxRateRow ? recordTaxRate(preferredTaxRateRow) : null));
  const resolvedTaxRateId = selectedTaxRate ? String(selectedTaxRate.id) : '';
  const partyRows = partyKind === 'vendor' ? vendors : customers;
  const selectedParty = partyRows.find((item) => item.syncUuid === partySyncUuid) ?? null;
  const selectedPartyName = selectedParty
    ? recordName(partyKind === 'vendor' ? 'vendors' : 'customers', selectedParty.data)
    : String(record?.data.party_name ?? '');
  const selectedPartyEmail = String(selectedParty?.data.email ?? record?.data.party_email ?? '');
  const selectedPartyPhone = String(
    selectedParty?.data.phone ?? selectedParty?.data.mobile ?? record?.data.party_phone ?? '',
  );
  const selectedPartyAddress = selectedParty
    ? String(selectedParty.data.full_address ?? selectedParty.data.address ?? '').trim() ||
      [
        selectedParty.data.address_line1,
        selectedParty.data.address_line2,
        selectedParty.data.city,
        selectedParty.data.state,
        selectedParty.data.postal_code,
        selectedParty.data.country,
      ]
        .filter(Boolean)
        .join(', ')
    : String(record?.data.party_address ?? '');
  const canEdit = canPushInvoices && !recordMissing && record?.syncStatus !== 'synced';
  const totals = useMemo(
    () =>
      calculateInvoiceTotals(lines, adjustments, {
        currencyCode,
        enabled: vatEnabled,
        taxRate: selectedTaxRate,
        appliesTo: vatAppliesTo,
      }),
    [currencyCode, adjustments, lines, selectedTaxRate, vatAppliesTo, vatEnabled],
  );

  const recoverTaxRateCatalog = async () => {
    if (!scopeKey || refreshingReferences) return;
    setRefreshingReferences(true);
    try {
      if (useSyncStore.getState().status === 'syncing') await sync();
      await resetInvoiceTaxRatePullState(scopeKey);
      await sync();
      const catalog = await loadInvoiceReferenceCatalog(scopeKey);
      applyReferenceCatalog(catalog);

      const matchingTaxRates = catalog.taxRates.filter((row) => {
        const rate = recordTaxRate(row);
        return (
          rate.is_active !== false &&
          taxRateAppliesToParty(rate, partyKind) &&
          taxRateIsEffective(rate, invoiceDate)
        );
      });
      if (matchingTaxRates.length === 0) {
        const currentSync = useSyncStore.getState();
        Alert.alert(
          currentSync.status === 'offline' ? 'You are offline' : 'Tax codes unavailable',
          currentSync.error ??
            (currentSync.status === 'offline'
              ? 'Reconnect and tap Refresh tax codes again.'
              : `The server returned no active tax code for this ${partyKind === 'vendor' ? 'purchase' : 'sales'} invoice on ${invoiceDate}. Configure an active tax rate on the web whose effective dates include the invoice date, then refresh again.`),
        );
      }
    } catch (error) {
      Alert.alert(
        'Could not refresh tax codes',
        error instanceof Error ? error.message : 'Please try again when you are online.',
      );
    } finally {
      setRefreshingReferences(false);
    }
  };

  useEffect(() => {
    if (
      !session ||
      loading ||
      record?.data.status === 'posted' ||
      currencyCode === baseCurrency
    )
      return;
    let active = true;
    void apiClient
      .get<DocumentCurrencySnapshot>(
        tenantApiPath(session.tenant.slug, 'accounting/currency/rate'),
        { params: { currency: currencyCode, date: invoiceDate } },
      )
      .then((response) => {
        if (active) {
          setCurrencyRate(response.data);
          setCurrencyError(null);
        }
      })
      .catch(() => {
        if (active)
          setCurrencyError(
            'A current dated rate could not be verified. Reconnect and refresh before posting.',
          );
      });
    return () => {
      active = false;
    };
  }, [
    session,
    loading,
    record?.data.status,
    currencyCode,
    baseCurrency,
    invoiceDate,
    lastSyncedAt,
  ]);

  const storedDraft = useMemo<StoredComposerDraft>(
    () => ({
      voucherTypeId,
      transactionCurrencyCode: currencyCode,
      currencyRate,
      invoiceDate,
      dueDate,
      partySyncUuid,
      referenceNumber,
      narration,
      termsAndConditions,
      notes,
      provisionalNumber: clientNumber,
      partyKind,
      partyName: selectedPartyName,
      partyEmail: selectedPartyEmail,
      partyPhone: selectedPartyPhone,
      partyAddress: selectedPartyAddress,
      voucherTypeName: String(
        selectedVoucherTypeRow?.data.name ?? selectedVoucherTypeRow?.data.code ?? 'Invoice',
      ),
      lines,
      adjustments,
      vatEnabled,
      vatAppliesTo,
      taxRateId: resolvedTaxRateId,
      taxRate: selectedTaxRate,
    }),
    [
      currencyCode,
      currencyRate,
      adjustments,
      clientNumber,
      dueDate,
      invoiceDate,
      lines,
      narration,
      notes,
      partyKind,
      partySyncUuid,
      referenceNumber,
      resolvedTaxRateId,
      selectedPartyAddress,
      selectedPartyEmail,
      selectedPartyName,
      selectedPartyPhone,
      selectedTaxRate,
      selectedVoucherTypeRow?.data.code,
      selectedVoucherTypeRow?.data.name,
      termsAndConditions,
      vatAppliesTo,
      vatEnabled,
      voucherTypeId,
    ],
  );

  useEffect(() => {
    if (
      !scopeKey ||
      loading ||
      saving ||
      record ||
      recordMissing ||
      !canPushInvoices ||
      !draftTouched
    )
      return;
    const timer = setTimeout(() => {
      setAutosaveState('saving');
      void saveInvoiceDraft({
        scopeKey,
        draftUuid: workingDraftUuid,
        payload: storedDraft,
        searchText: [
          selectedPartyName,
          referenceNumber,
          narration,
          notes,
          ...lines.map((line) => line.name),
        ].join(' '),
      })
        .then(() => setAutosaveState('saved'))
        .catch(() => setAutosaveState('idle'));
    }, 650);
    return () => clearTimeout(timer);
  }, [
    canPushInvoices,
    draftTouched,
    lines,
    loading,
    narration,
    notes,
    record,
    recordMissing,
    referenceNumber,
    saving,
    scopeKey,
    selectedPartyName,
    storedDraft,
    workingDraftUuid,
  ]);

  const availableProducts = useMemo(
    () =>
      products.filter((product) => {
        if (product.data.is_active === false) return false;
        return partyKind === 'vendor'
          ? product.data.is_purchasable !== false
          : product.data.is_saleable !== false;
      }),
    [partyKind, products],
  );

  const selectorRows = useMemo(() => {
    const needle = selectorSearch.trim().toLocaleLowerCase();
    const source =
      selector === 'party'
        ? partyRows
        : selector === 'product'
          ? availableProducts
          : ledgerAccounts.filter((account) => Boolean(account.serverId));
    if (!needle) return source;
    return source.filter((item) =>
      Object.values(item.data).some(
        (value) =>
          (typeof value === 'string' || typeof value === 'number') &&
          String(value).toLocaleLowerCase().includes(needle),
      ),
    );
  }, [availableProducts, ledgerAccounts, partyRows, selector, selectorSearch]);

  const money = (value: number | null | undefined) =>
    `${currency}${Number(value ?? 0).toLocaleString(undefined, {
    minimumFractionDigits: currencyPrecision(currencyCode),
      maximumFractionDigits: currencyPrecision(currencyCode),
    })}`;

  const chooseVoucherType = (row: LocalRecord) => {
    const previousPartyKind = classification.partyKind;
    const nextPartyKind = classifyInvoiceVoucherType(recordType(row), allVoucherTypeData).partyKind;
    setVoucherTypeId(String(row.data.id ?? row.serverId ?? ''));
    if (previousPartyKind && nextPartyKind && previousPartyKind !== nextPartyKind)
      setPartySyncUuid('');
    touch();
  };

  const addProduct = (product: LocalRecord) => {
    setLines((current) => {
      const existing = current.find((line) => line.productSyncUuid === product.syncUuid);
      if (existing)
        return current.map((line) =>
          line.productSyncUuid === product.syncUuid
            ? { ...line, quantity: String((parseFiniteDecimal(line.quantity) ?? 0) + 1) }
            : line,
        );
      const rate =
        partyKind === 'vendor'
          ? (product.data.purchase_rate ?? 0)
          : (product.data.sales_rate ?? product.data.selling_price ?? product.data.mrp ?? 0);
      return [
        ...current,
        {
          productSyncUuid: product.syncUuid,
          name: recordName('products', product.data),
          description: String(product.data.description ?? product.data.name ?? ''),
          quantity: '1',
          rate: String(Number(rate) / Number(currencyRate?.exchange_rate ?? 1)),
          discount: '0',
          vatRate: '0',
        },
      ];
    });
    setSelector(null);
    setSelectorSearch('');
    touch();
  };

  const changeLine = (
    index: number,
    key: keyof Pick<InvoiceLineDraft, 'description' | 'quantity' | 'rate' | 'discount' | 'vatRate'>,
    value: string,
  ) => {
    setLines((current) =>
      current.map((line, position) => (position === index ? { ...line, [key]: value } : line)),
    );
    touch();
  };

  const addAdjustment = (account: LocalRecord) => {
    if (!account.serverId) return;
    setAdjustments((current) => [
      ...current,
      {
        key: Crypto.randomUUID(),
        ledgerAccountId: account.serverId!,
        accountName: String(account.data.name ?? account.data.code ?? 'Ledger account'),
        amount: '0',
        narration: '',
      },
    ]);
    setSelector(null);
    setSelectorSearch('');
    touch();
  };

  const saveQuickParty = async () => {
    if (!scopeKey || !partyKind) return;
    const firstName = quickParty.firstName.trim() || quickParty.companyName.trim();
    if (!firstName) {
      Alert.alert('Name required', `Enter a ${partyKind} name or company name.`);
      return;
    }
    const table = partyKind === 'vendor' ? 'vendors' : 'customers';
    if (!canCreateMobileParty(invoiceAccess, table)) {
      Alert.alert('Not permitted', `Your role cannot add ${table} from this device.`);
      return;
    }
    setSavingParty(true);
    try {
      const payload: Record<string, unknown> = {
        first_name: firstName,
        company_name: quickParty.companyName.trim() || null,
        email: quickParty.email.trim() || null,
        phone: quickParty.phone.trim() || null,
        status: 'active',
        [partyKind === 'vendor' ? 'vendor_type' : 'customer_type']: quickParty.companyName.trim()
          ? 'business'
          : 'individual',
      };
      const syncUuid = await saveOfflineRecord({
        scopeKey,
        table,
        data: payload,
        action: 'create',
      });
      const created = await getRecord(scopeKey, table, syncUuid);
      if (created) {
        if (partyKind === 'vendor') setVendors((current) => [created, ...current]);
        else setCustomers((current) => [created, ...current]);
      }
      setPartySyncUuid(syncUuid);
      setQuickParty(emptyQuickParty);
      setShowQuickParty(false);
      setSelector(null);
      touch();
    } catch (error) {
      Alert.alert('Party not saved', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSavingParty(false);
    }
  };

  const invoiceInput = (status: 'draft' | 'posted'): InvoiceDraftInput => ({
    transactionCurrencyCode: currencyCode,
    reviewedCurrencyRateId: currencyRate?.currency_rate_id,
    voucherType: selectedVoucherTypeRow ? recordType(selectedVoucherTypeRow) : null,
    voucherTypes: allVoucherTypeData,
    invoiceDate,
    dueDate,
    partySyncUuid,
    referenceNumber,
    narration,
    termsLabel: 'Terms & Conditions',
    termsAndConditions,
    notesLabel: 'Notes',
    notes,
    lines,
    additionalLedgerAdjustments: adjustments,
    vatEnabled,
    taxRate: selectedTaxRate,
    vatAppliesTo,
    status,
    provisionalNumber: clientNumber,
  });

  const resetForAnother = () => {
    setRecord(null);
    setCurrencyCode(baseCurrency);
    setCurrencyRate(null);
    setCurrencyError(null);
    setWorkingDraftUuid(Crypto.randomUUID());
    setPartySyncUuid('');
    setReferenceNumber('');
    setNarration('');
    setTermsAndConditions('');
    setNotes('');
    setTermsAndNotesExpanded(false);
    setLines([]);
    setAdjustments([]);
    setVatEnabled(false);
    setVatAppliesTo('items_only');
    setFallbackTaxRate(null);
    setInvoiceDate(localCalendarDate());
    setDueDate('');
    setClientNumber(provisionalNumber());
    setIssues([]);
    setSyncError(null);
    setDraftTouched(false);
    setAutosaveState('idle');
  };

  const submit = async (status: 'draft' | 'posted', createAnother = false) => {
    if (!scopeKey || !canEdit) return;
    if (currencyCode !== baseCurrency && (!currencyRate || currencyError)) {
      Alert.alert(
        'Review exchange rate',
        currencyError ?? 'Reconnect to review the dated rate before queuing a foreign invoice.',
      );
      return;
    }
    const built = buildInvoiceSyncPayload(invoiceInput(status));
    if (!built.ok) {
      setIssues(built.issues);
      Alert.alert(
        'Check invoice details',
        built.issues[0]?.message ?? 'Complete the required fields.',
      );
      return;
    }
    if (status === 'posted') {
      const possibleDuplicates = (await listRecords(scopeKey, 'vouchers', '', 1000)).filter(
        (candidate) => {
          if (candidate.syncUuid === record?.syncUuid) return false;
          const sameParty =
            String(candidate.data.customer_sync_uuid ?? candidate.data.vendor_sync_uuid ?? '') ===
            partySyncUuid;
          const sameDate = toCalendarDate(candidate.data.voucher_date) === invoiceDate;
          const sameTotal =
            Math.abs(
              Number(candidate.data.total_amount ?? 0) - Number(built.totals.grandTotal ?? 0),
            ) < 0.01;
          return sameParty && sameDate && sameTotal;
        },
      );
      if (
        possibleDuplicates.length &&
        !(await confirmPossibleDuplicate(
          'An invoice for this party, date and total is already saved on this device. Continue only if this is intentional.',
        ))
      )
        return;
    }

    const localPayload: Record<string, unknown> = {
      ...built.payload,
      voucher_type_name: String(
        selectedVoucherTypeRow?.data.name ?? selectedVoucherTypeRow?.data.code ?? 'Invoice',
      ),
      party_type: partyKind,
      party_name: selectedPartyName,
      party_email: selectedPartyEmail,
      party_phone: selectedPartyPhone,
      party_address: selectedPartyAddress,
      subtotal_amount: built.totals.subtotal,
      discount_amount: built.totals.discountTotal,
      tax_rate_name: selectedTaxRate?.name ?? selectedTaxRate?.code ?? null,
      tax_rate: built.totals.vatRate,
      tax_treatment: selectedTaxRate?.treatment ?? null,
      total_amount: built.totals.grandTotal,
      items: built.payload.items.map((item, index) => ({
        ...item,
        name: lines[index]?.name ?? item.description,
      })),
    };

    setSaving(true);
    setIssues([]);
    try {
      const syncUuid = await saveOfflineCreateOnlyRecord({
        scopeKey,
        table: 'vouchers',
        data: localPayload,
        syncUuid: record?.syncUuid,
      });
      setDraftTouched(false);
      if (!record) await deleteInvoiceDraft(scopeKey, workingDraftUuid);
      await sync();
      const [saved, outbox] = await Promise.all([
        getRecord(scopeKey, 'vouchers', syncUuid),
        listOutbox(scopeKey),
      ]);
      const queued = outbox.find((item) => item.table === 'vouchers' && item.syncUuid === syncUuid);
      if (createAnother) resetForAnother();

      if (saved?.syncStatus === 'synced') {
        const official = String(
          saved.data.voucher_number ??
            saved.data.official_voucher_number ??
            'assigned by the server',
        );
        Alert.alert(
          status === 'posted' ? 'Invoice posted' : 'Draft synced',
          `Official number: ${official}`,
          createAnother ? undefined : [{ text: 'Done', onPress: () => goBack(INVOICE_LIST_HREF) }],
        );
      } else if (saved?.syncStatus === 'failed' || saved?.syncStatus === 'conflict') {
        Alert.alert(
          'Saved, but sync needs attention',
          queued?.error ??
            'The invoice is safe on this device. Open it from the invoice list to correct and retry it.',
          createAnother ? undefined : [{ text: 'View list', onPress: () => goBack(INVOICE_LIST_HREF) }],
        );
      } else {
        Alert.alert(
          status === 'posted' ? 'Posting queued' : 'Draft saved offline',
          status === 'posted'
            ? 'The invoice is safe on this device. It will be labelled Posted only after the server validates it.'
            : 'The invoice is safe on this device and will receive its official number when connection returns.',
          createAnother ? undefined : [{ text: 'Done', onPress: () => goBack(INVOICE_LIST_HREF) }],
        );
      }
    } catch (error) {
      Alert.alert(
        'Invoice not saved',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const retrySync = async () => {
    if (!scopeKey || !record) return;
    setSaving(true);
    try {
      await retryFailedOutbox(scopeKey);
      await sync();
      const [updated, outbox] = await Promise.all([
        getRecord(scopeKey, 'vouchers', record.syncUuid),
        listOutbox(scopeKey),
      ]);
      setRecord(updated);
      const queued = outbox.find(
        (item) => item.table === 'vouchers' && item.syncUuid === record.syncUuid,
      );
      setSyncError(queued?.error ?? null);
      Alert.alert(
        updated?.syncStatus === 'synced' ? 'Invoice synced' : 'Still needs attention',
        queued?.error ?? 'The server accepted this invoice.',
      );
    } finally {
      setSaving(false);
    }
  };

  const shareInvoicePdf = async () => {
    if (!session || !scopeKey || !record) return;
    setExporting(true);
    try {
      const document = await requestInvoicePdf({
        tenantSlug: session.tenant.slug,
        scopeKey,
        invoiceSyncUuid: record.syncUuid,
      });
      await cacheAndSharePdf(document);
    } catch (error) {
      Alert.alert('Could not share invoice', getApiErrorMessage(error));
    } finally {
      setExporting(false);
    }
  };

  const openOfflinePreview = async () => {
    if (!scopeKey || preparingPreview) return;
    if (record && draftTouched) {
      Alert.alert(
        'Save changes before preview',
        'The A4 preview uses the invoice stored on this device. Save your current changes first so the preview cannot show an older version.',
      );
      return;
    }
    setPreparingPreview(true);
    try {
      if (record) {
        router.push({
          pathname: '/documents/[kind]/preview',
          params: { kind: 'invoices', syncUuid: record.syncUuid },
        });
        return;
      }

      const saved = await saveInvoiceDraft({
        scopeKey,
        draftUuid: workingDraftUuid,
        payload: storedDraft,
        searchText: [
          selectedPartyName,
          referenceNumber,
          narration,
          notes,
          ...lines.map((line) => line.name),
        ].join(' '),
      });
      setWorkingDraftUuid(saved.draftUuid);
      setAutosaveState('saved');
      router.push({
        pathname: '/documents/[kind]/preview',
        params: { kind: 'invoices', draftUuid: saved.draftUuid },
      });
    } catch (error) {
      Alert.alert(
        'Preview unavailable',
        error instanceof Error ? error.message : 'The local invoice preview could not be prepared.',
      );
    } finally {
      setPreparingPreview(false);
    }
  };

  const canRecordPayment =
    record?.syncStatus === 'synced' &&
    record.data.status === 'posted' &&
    Boolean(record.serverId) &&
    canManageMobileInvoicePayments(invoiceAccess);
  const paymentAccounts = ledgerAccounts.filter(
    (item) =>
      Boolean(item.serverId) &&
      (item.data.is_money_account === true ||
        (item.data.is_money_account === undefined && item.data.account_type === 'asset')),
  );

  const submitPayment = async () => {
    if (!session || !record?.serverId || !canRecordPayment) return;
    const account = paymentAccounts.find((item) => item.syncUuid === paymentAccountId);
    const amount = parseFiniteDecimal(paymentAmount);
    if (!account?.serverId || amount === null || amount <= 0) {
      Alert.alert(
        'Complete payment details',
        'Choose a cash or bank account and enter a valid amount.',
      );
      return;
    }
    const maximum = Number(
      record.data.balance_due ??
        (record.data.currency_payment_summary as { balance_due?: string } | undefined)
          ?.balance_due ??
        record.data.transaction_total_amount ??
        record.data.total_amount ??
        0,
    );
    if (maximum > 0 && amount > maximum) {
      Alert.alert('Amount is too high', `Payment cannot be greater than ${money(maximum)}.`);
      return;
    }
    const accountAmount = parseFiniteDecimal(paymentAccountAmount);
    const feeAmount = parseFiniteDecimal(paymentFee);
    if (
      record.data.transaction_currency_code &&
      (accountAmount === null || accountAmount <= 0 || feeAmount === null || feeAmount < 0)
    ) {
      Alert.alert(
        'Review account amounts',
        'Enter the actual amount in the selected bank or cash account currency and valid bank charges.',
      );
      return;
    }
    setRecordingPayment(true);
    try {
      let previewFingerprint: string | undefined;
      if (record.data.transaction_currency_code) {
        const preview = await previewInvoicePayment({
          tenantSlug: session.tenant.slug,
          invoiceServerId: record.serverId,
          date: paymentDate,
          amount,
          bankAccountId: Number(account.serverId),
          accountAmount: accountAmount!,
          feeAmount: feeAmount!,
        });
        const confirmed = await new Promise<boolean>((resolve) =>
          Alert.alert(
            'Review settlement',
            `Clear ${preview.document_currency_code} ${preview.document_amount}\nAccount movement: ${preview.account_currency_code} ${preview.net_account_movement}\nFX gain: ${preview.base_currency_code} ${preview.exchange_gain}\nFX loss: ${preview.base_currency_code} ${preview.exchange_loss}`,
            [
              { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
              { text: 'Post settlement', onPress: () => resolve(true) },
            ],
            { cancelable: true, onDismiss: () => resolve(false) },
          ),
        );
        if (!confirmed) return;
        previewFingerprint = preview.fingerprint;
      }
      const result = await recordInvoicePayment({
        tenantSlug: session.tenant.slug,
        invoiceServerId: record.serverId,
        date: paymentDate,
        amount,
        allocation: record.data.transaction_currency_code
          ? {
              accountAmount: accountAmount!,
              feeAmount: feeAmount!,
              idempotencyKey: paymentKey,
              previewFingerprint,
            }
          : undefined,
        bankAccountId: Number(account.serverId),
        reference: paymentReference.trim() || null,
        notes: paymentNotes.trim() || null,
      });
      Alert.alert('Payment recorded', result.message);
      setPaymentAmount('');
      setPaymentAccountAmount('');
      setPaymentFee('0');
      setPaymentKey(Crypto.randomUUID());
      setPaymentReference('');
      setPaymentNotes('');
      void sync();
    } catch (error) {
      Alert.alert('Could not record payment', getApiErrorMessage(error));
    } finally {
      setRecordingPayment(false);
    }
  };

  if (loading) {
    return (
      <Screen>
        <AppHeader back backHref={INVOICE_LIST_HREF} title="Invoice" subtitle="Loading saved data" />
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Preparing your offline invoice workspace...</Text>
        </View>
      </Screen>
    );
  }

  if (recordMissing) {
    return (
      <Screen>
        <AppHeader back backHref={INVOICE_LIST_HREF} title="Invoice not found" />
        <View style={styles.empty}>
          <AlertCircle size={36} color={colors.danger} />
          <Text style={styles.emptyTitle}>This local invoice is unavailable</Text>
          <Text style={styles.emptyText}>
            Return to the invoice list and refresh your synced data.
          </Text>
        </View>
      </Screen>
    );
  }

  const headerNumber = record
    ? String(
        record.data.voucher_number ??
          record.data.official_voucher_number ??
          record.data.client_voucher_number ??
          'Mobile invoice',
      )
    : 'New invoice';
  const selectorTitle =
    selector === 'party'
      ? `Choose ${partyKind ?? 'party'}`
      : selector === 'product'
        ? 'Add product or service'
        : 'Choose adjustment account';
  const formIssue = issues[0]?.message ?? null;
  const taxPostingLabel = partyKind === 'vendor' ? 'Input VAT' : 'Output VAT';
  const selectedTaxName = String(selectedTaxRate?.name ?? selectedTaxRate?.code ?? 'VAT');
  const treatmentLabel = String(selectedTaxRate?.treatment ?? '')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());

  return (
    <>
      <Screen contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AppHeader
          back
          backHref={INVOICE_LIST_HREF}
          title={headerNumber}
          subtitle={
            record
              ? `${String(record.data.status ?? 'draft')} · ${record.syncStatus}`
              : autosaveState === 'saving'
                ? 'Saving locally...'
                : autosaveState === 'saved'
                  ? 'Autosaved on this device'
                  : 'Online and offline ready'
          }
          action={record ? <SyncStatusBadge status={record.syncStatus} /> : undefined}
        />
        <View style={styles.twoColumns}>
          {(bootstrap?.tenant.multi_currency?.enabled
            ? bootstrap.tenant.multi_currency.enabled_currencies
            : [baseCurrency]
          ).map((code) => (
            <Pressable
              key={code}
              disabled={!canEdit}
              onPress={() => {
                setCurrencyCode(code);
                setCurrencyRate(null);
                setCurrencyError(null);
                touch();
              }}
              style={styles.selectCard}
            >
              <Text style={styles.selectTitle}>
                {currencyCode === code ? '✓ ' : ''}
                {code}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.selectMeta}>
          {currencyCode === baseCurrency
            ? `Accounting currency: ${baseCurrency}`
            : (currencyError ??
              (currencyRate
                ? `1 ${currencyCode} = ${currencyRate.exchange_rate} ${baseCurrency} · ${currencyRate.exchange_rate_date}`
                : 'Reviewing dated exchange rate…'))}
        </Text>

        <View style={[styles.safetyCard, syncState === 'offline' && styles.offlineCard]}>
          <View style={styles.safetyIcon}>
            <Check size={18} color={colors.secondary} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.safetyTitle}>Local-first invoice</Text>
            <Text style={styles.safetyText}>
              Your work stays on this device. Official numbering and posting are confirmed by the
              server.
            </Text>
          </View>
        </View>

        {!canEdit ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>
              {canPushInvoices
                ? 'This invoice is server-confirmed and read-only on this device.'
                : 'Your current role cannot create invoices on mobile.'}
            </Text>
          </View>
        ) : null}
        {syncError ? (
          <View style={styles.errorCard}>
            <AlertCircle size={20} color={colors.danger} />
            <View style={styles.flex}>
              <Text style={styles.errorTitle}>Sync needs attention</Text>
              <Text style={styles.errorText}>{syncError}</Text>
            </View>
            <Pressable disabled={saving} onPress={() => void retrySync()} style={styles.retry}>
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        <Text style={styles.section}>Invoice type</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.typeChoices}
        >
          {invoiceVoucherTypes.map((type) => {
            const id = String(type.data.id ?? type.serverId ?? '');
            const selected = id === voucherTypeId;
            const typeClass = classifyInvoiceVoucherType(recordType(type), allVoucherTypeData);
            return (
              <Pressable
                key={type.syncUuid}
                disabled={!canEdit}
                onPress={() => chooseVoucherType(type)}
                style={[styles.typeChoice, selected && styles.typeChoiceSelected]}
              >
                <Text style={[styles.typeName, selected && styles.typeNameSelected]}>
                  {String(type.data.name ?? type.data.code ?? 'Invoice')}
                </Text>
                <Text style={styles.typeMeta}>
                  {typeClass.partyKind === 'vendor' ? 'Vendor' : 'Customer'} ·{' '}
                  {String(type.data.code ?? '')}
                </Text>
              </Pressable>
            );
          })}
          {!invoiceVoucherTypes.length ? (
            <View style={styles.referenceEmpty}>
              <Text style={styles.selectorEmptyText}>
                {syncState === 'syncing' || refreshingReferences
                  ? 'Downloading invoice types...'
                  : 'Invoice types are not available on this device yet.'}
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={syncState === 'syncing' || refreshingReferences}
                onPress={() => void recoverReferenceCatalog()}
                style={[
                  styles.referenceRefresh,
                  (syncState === 'syncing' || refreshingReferences) &&
                    styles.referenceRefreshDisabled,
                ]}
              >
                <RefreshCw size={15} color={colors.primary} />
                <Text style={styles.referenceRefreshText}>Refresh invoice types</Text>
              </Pressable>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.sectionRow}>
          <Text style={styles.section}>{partyKind === 'vendor' ? 'Vendor' : 'Customer'}</Text>
          {canEdit ? (
            <Pressable onPress={() => setSelector('party')} style={styles.inlineAction}>
              <Search size={15} color={colors.primary} />
              <Text style={styles.inlineActionText}>Find or add</Text>
            </Pressable>
          ) : null}
        </View>
        <Pressable
          disabled={!canEdit}
          onPress={() => setSelector('party')}
          style={[styles.selectCard, selectedPartyName && styles.selectCardChosen]}
        >
          <View style={styles.selectIcon}>
            {selectedPartyName ? (
              <Check size={19} color={colors.secondary} />
            ) : (
              <ChevronDown size={19} color={colors.primary} />
            )}
          </View>
          <View style={styles.flex}>
            <Text style={styles.selectTitle}>
              {selectedPartyName || `Choose a ${partyKind ?? 'party'}`}
            </Text>
            <Text style={styles.selectMeta}>
              {selectedParty
                ? String(
                    selectedParty.data.email ?? selectedParty.data.phone ?? 'Saved for offline use',
                  )
                : 'Search cached records or create one offline'}
            </Text>
          </View>
          {canEdit ? <ChevronDown size={18} color={colors.inkMuted} /> : null}
        </Pressable>

        <Text style={styles.section}>Invoice details</Text>
        <View style={styles.card}>
          <View style={styles.twoColumns}>
            <View style={styles.column}>
              <DateField
                variant="form"
                label="Invoice date"
                title="Choose invoice date"
                value={invoiceDate}
                onChange={(value) => {
                  setInvoiceDate(value);
                  touch();
                }}
                clearable={false}
                disabled={!canEdit}
              />
            </View>
            <View style={styles.column}>
              <DateField
                variant="form"
                label="Due date"
                title="Choose due date"
                value={dueDate}
                onChange={(value) => {
                  setDueDate(value);
                  touch();
                }}
                placeholder="Optional"
                minimumDate={invoiceDate || undefined}
                disabled={!canEdit}
              />
            </View>
          </View>
          <FormField
            label="Reference number (optional)"
            value={referenceNumber}
            onChangeText={(value) => {
              setReferenceNumber(value);
              touch();
            }}
            editable={canEdit}
          />
          <FormField
            label="Narration (optional)"
            value={narration}
            onChangeText={(value) => {
              setNarration(value);
              touch();
            }}
            multiline
            numberOfLines={2}
            style={styles.narrationInput}
            editable={canEdit}
          />
        </View>

        <View style={styles.sectionRow}>
          <Text style={styles.section}>Items</Text>
          {canEdit ? (
            <Pressable onPress={() => setSelector('product')} style={styles.inlineAction}>
              <Plus size={16} color={colors.primary} />
              <Text style={styles.inlineActionText}>Add item</Text>
            </Pressable>
          ) : null}
        </View>
        {lines.map((line, index) => {
          const calculated = totals.lines[index];
          return (
            <View key={`${line.productSyncUuid}-${index}`} style={styles.lineCard}>
              <View style={styles.lineHeader}>
                <View style={styles.lineNumber}>
                  <Text style={styles.lineNumberText}>{index + 1}</Text>
                </View>
                <View style={styles.flex}>
                  <Text numberOfLines={1} style={styles.lineName}>
                    {line.name}
                  </Text>
                  <Text style={styles.lineMeta}>
                    {calculated?.valid ? money(calculated.totalAmount) : 'Check line values'}
                  </Text>
                </View>
                {canEdit ? (
                  <Pressable
                    accessibilityLabel={`Remove ${line.name}`}
                    hitSlop={10}
                    onPress={() => {
                      setLines((current) => current.filter((_, position) => position !== index));
                      touch();
                    }}
                  >
                    <Trash2 size={19} color={colors.danger} />
                  </Pressable>
                ) : null}
              </View>
              <FormField
                label="Description"
                value={String(line.description)}
                onChangeText={(value) => changeLine(index, 'description', value)}
                editable={canEdit}
              />
              <View style={styles.twoColumns}>
                <View style={styles.column}>
                  <FormField
                    label="Quantity"
                    value={String(line.quantity)}
                    onChangeText={(value) => changeLine(index, 'quantity', value)}
                    keyboardType="decimal-pad"
                    editable={canEdit}
                  />
                </View>
                <View style={styles.column}>
                  <AmountField
                    label={`Rate (${currency})`}
                    value={line.rate}
                    onChangeText={(value) => changeLine(index, 'rate', value)}
                    editable={canEdit}
                  />
                </View>
              </View>
              {calculated?.issues[0] ? (
                <Text style={styles.lineError}>{calculated.issues[0].message}</Text>
              ) : null}
            </View>
          );
        })}
        {!lines.length ? (
          <Pressable
            disabled={!canEdit}
            onPress={() => setSelector('product')}
            style={styles.addEmpty}
          >
            <PackagePlus size={28} color={colors.primary} />
            <Text style={styles.addEmptyTitle}>Add your first item</Text>
            <Text style={styles.addEmptyText}>
              Products and services cached on this device are available offline.
            </Text>
          </Pressable>
        ) : null}

        <View style={styles.sectionRow}>
          <Text style={styles.section}>Charges & discounts</Text>
          {canEdit ? (
            <Pressable onPress={() => setSelector('adjustment')} style={styles.inlineAction}>
              <Plus size={16} color={colors.primary} />
              <Text style={styles.inlineActionText}>Add</Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.sectionHint}>
          Use a positive amount for a charge or a negative amount for a discount.
        </Text>
        {adjustments.map((adjustment, index) => (
          <View key={adjustment.key} style={styles.adjustmentCard}>
            <View style={styles.adjustmentHeader}>
              <Text numberOfLines={1} style={styles.adjustmentName}>
                {adjustment.accountName}
              </Text>
              {canEdit ? (
                <Pressable
                  onPress={() => {
                    setAdjustments((current) =>
                      current.filter((item) => item.key !== adjustment.key),
                    );
                    touch();
                  }}
                >
                  <X size={18} color={colors.danger} />
                </Pressable>
              ) : null}
            </View>
            <View style={styles.twoColumns}>
              <View style={styles.column}>
                <AmountField
                  label="Amount"
                  value={adjustment.amount}
                  onChangeText={(value) => {
                    setAdjustments((current) =>
                      current.map((item, position) =>
                        position === index ? { ...item, amount: value } : item,
                      ),
                    );
                    touch();
                  }}
                  allowNegative
                  editable={canEdit}
                />
              </View>
              <View style={styles.column}>
                <FormField
                  label="Description"
                  value={String(adjustment.narration ?? '')}
                  onChangeText={(value) => {
                    setAdjustments((current) =>
                      current.map((item, position) =>
                        position === index ? { ...item, narration: value } : item,
                      ),
                    );
                    touch();
                  }}
                  editable={canEdit}
                />
              </View>
            </View>
          </View>
        ))}

        <Text style={styles.section}>VAT</Text>
        <View style={styles.vatCard}>
          <View style={styles.vatToggleRow}>
            <View style={styles.flex}>
              <Text style={styles.vatTitle}>
                Apply {selectedTaxName} — {taxPostingLabel}
              </Text>
              <Text style={styles.vatHelp}>
                VAT is calculated from the configured tax code, just like the web invoice.
              </Text>
            </View>
            <Switch
              disabled={!canEdit || (applicableTaxRates.length === 0 && !vatEnabled)}
              value={vatEnabled}
              onValueChange={(enabled) => {
                setVatEnabled(enabled);
                touch();
              }}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.surface}
            />
          </View>
          {applicableTaxRates.length === 0 ? (
            <View style={styles.vatEmpty}>
              <Text style={styles.vatWarning}>
                No active tax code applies to this invoice type and date. Sync reference data or
                configure tax rates on the web.
              </Text>
              {canEdit ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={syncState === 'syncing' || refreshingReferences}
                  onPress={() => void recoverTaxRateCatalog()}
                  style={[
                    styles.referenceRefresh,
                    (syncState === 'syncing' || refreshingReferences) &&
                      styles.referenceRefreshDisabled,
                  ]}
                >
                  {syncState === 'syncing' || refreshingReferences ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <RefreshCw size={15} color={colors.primary} />
                  )}
                  <Text style={styles.referenceRefreshText}>
                    {syncState === 'syncing' || refreshingReferences
                      ? 'Refreshing tax codes...'
                      : 'Refresh tax codes'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {vatEnabled ? (
            <>
              <Text style={styles.fieldLabel}>Tax code</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.taxChoices}
              >
                {applicableTaxRates.map((row) => {
                  const rate = recordTaxRate(row);
                  const id = String(row.data.id ?? row.serverId ?? '');
                  const selected = id === resolvedTaxRateId;
                  return (
                    <Pressable
                      key={row.syncUuid}
                      disabled={!canEdit}
                      onPress={() => {
                        setTaxRateId(id);
                        setFallbackTaxRate(null);
                        touch();
                      }}
                      style={[styles.taxChoice, selected && styles.taxChoiceSelected]}
                    >
                      <Text
                        style={[styles.taxChoiceName, selected && styles.taxChoiceNameSelected]}
                      >
                        {String(rate.name ?? rate.code ?? 'VAT')}
                      </Text>
                      <Text style={styles.taxChoiceMeta}>
                        {String(rate.treatment).replaceAll('_', ' ')} ·{' '}
                        {Number(rate.rate).toLocaleString()}%
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <Text style={styles.fieldLabel}>VAT applies to</Text>
              <View style={styles.vatAppliesChoices}>
                {(
                  [
                    ['items_only', 'Items only'],
                    ['items_and_charges', 'Items + charges/discounts'],
                  ] as const
                ).map(([value, label]) => (
                  <Pressable
                    key={value}
                    disabled={!canEdit}
                    onPress={() => {
                      setVatAppliesTo(value);
                      touch();
                    }}
                    style={[
                      styles.vatAppliesChoice,
                      vatAppliesTo === value && styles.vatAppliesChoiceSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.vatAppliesText,
                        vatAppliesTo === value && styles.vatAppliesTextSelected,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {selectedTaxRate ? (
                <Text style={styles.taxHint}>
                  {treatmentLabel} treatment · posts to {taxPostingLabel}. Tax base:{' '}
                  {money(totals.vatBase)} at {Number(totals.vatRate ?? 0).toLocaleString()}%.
                </Text>
              ) : null}
            </>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Terms and notes"
          accessibilityHint={
            termsAndNotesExpanded ? 'Collapses the optional fields' : 'Expands the optional fields'
          }
          accessibilityState={{ expanded: termsAndNotesExpanded }}
          onPress={() => setTermsAndNotesExpanded((expanded) => !expanded)}
          style={styles.optionalSectionToggle}
        >
          <View style={styles.flex}>
            <Text style={styles.optionalSectionTitle}>Terms & notes</Text>
            <Text style={styles.optionalSectionHint}>
              {termsAndNotesExpanded
                ? 'Tap to hide optional fields'
                : termsAndConditions.trim() || notes.trim()
                  ? 'Optional details added'
                  : 'Tap to add optional details'}
            </Text>
          </View>
          <View style={styles.optionalSectionIcon}>
            {termsAndNotesExpanded ? (
              <ChevronUp size={18} color={colors.primary} />
            ) : (
              <ChevronDown size={18} color={colors.primary} />
            )}
          </View>
        </Pressable>
        {termsAndNotesExpanded ? (
          <View style={styles.card}>
            <FormField
              label="Terms & conditions (optional)"
              value={termsAndConditions}
              onChangeText={(value) => {
                setTermsAndConditions(value);
                touch();
              }}
              multiline
              editable={canEdit}
            />
            <FormField
              label="Notes (optional)"
              value={notes}
              onChangeText={(value) => {
                setNotes(value);
                touch();
              }}
              multiline
              editable={canEdit}
            />
          </View>
        ) : null}

        <View style={styles.totalsCard}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Items total</Text>
            <Text style={styles.totalAmount}>{money(totals.subtotal)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Charges / discounts</Text>
            <Text style={styles.totalAmount}>{money(totals.adjustmentsTotal)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>VAT</Text>
            <Text style={styles.totalAmount}>{money(totals.vatTotal)}</Text>
          </View>
          <View style={styles.grandTotal}>
            <Text style={styles.grandLabel}>Invoice total ({currencyCode})</Text>
            <Text style={styles.grandAmount}>{money(totals.grandTotal)}</Text>
          </View>
          {currencyRate && totals.grandTotal !== null ? (
            <Text style={styles.selectMeta}>
              Base preview: {baseCurrency}{' '}
              {(Number(totals.grandTotal) * Number(currencyRate.exchange_rate)).toLocaleString(
                undefined,
                {
                  minimumFractionDigits: baseCurrency === 'JPY' ? 0 : 2,
                  maximumFractionDigits: baseCurrency === 'JPY' ? 0 : 2,
                },
              )}
            </Text>
          ) : null}
        </View>

        {formIssue ? (
          <Text accessibilityRole="alert" style={styles.formError}>
            {formIssue}
          </Text>
        ) : null}
        {canEdit ? (
          <View style={styles.saveArea}>
            <View style={styles.saveRow}>
              <Button
                label="Save draft"
                variant={canPostInvoices ? 'secondary' : 'primary'}
                loading={saving}
                onPress={() => void submit('draft')}
                style={styles.saveButton}
              />
              {canPostInvoices ? (
                <Button
                  label="Save & post"
                  loading={saving}
                  onPress={() => void submit('posted')}
                  style={styles.saveButton}
                />
              ) : null}
            </View>
            {canPostInvoices ? (
              <Pressable
                disabled={saving}
                onPress={() => void submit('posted', true)}
                style={styles.postNew}
              >
                <Plus size={16} color={colors.primary} />
                <Text style={styles.postNewText}>Save, post & create another</Text>
              </Pressable>
            ) : null}
            <Text style={styles.saveHelp}>
              {canPostInvoices
                ? 'If you are offline, posting stays pending until the server validates the invoice.'
                : 'Your role can save drafts; posting requires the invoice post permission.'}
            </Text>
          </View>
        ) : null}

        {record || draftTouched || params.draftUuid ? (
          <Button
            label="Preview & print A4 offline"
            variant="secondary"
            loading={preparingPreview}
            onPress={() => void openOfflinePreview()}
            style={styles.secondaryButton}
          />
        ) : null}
        {record?.syncStatus === 'synced' ? (
          <Button
            label="Share official invoice PDF"
            variant="secondary"
            loading={exporting}
            onPress={() => void shareInvoicePdf()}
            style={styles.secondaryButton}
          />
        ) : null}

        {canRecordPayment ? (
          <View style={styles.paymentCard}>
            <Text style={styles.paymentTitle}>Record payment</Text>
            <Text style={styles.paymentHelp}>
              Online only. The server creates the official receipt or payment voucher.
            </Text>
            {record?.data.transaction_currency_code ? (
              <>
                <FormField
                  label="Actual gross bank / cash currency amount"
                  value={paymentAccountAmount}
                  onChangeText={setPaymentAccountAmount}
                  keyboardType="decimal-pad"
                />
                <FormField
                  label="Charges in account currency"
                  value={paymentFee}
                  onChangeText={setPaymentFee}
                  keyboardType="decimal-pad"
                />
                <Text style={styles.selectMeta}>
                  The payment amount clears the invoice currency. Enter the actual account amount
                  and charges; Ballie posts exchange differences separately.
                </Text>
              </>
            ) : null}
            <DateField
              variant="form"
              label="Payment date"
              title="Choose payment date"
              value={paymentDate}
              onChange={setPaymentDate}
              clearable={false}
            />
            <AmountField label="Amount" value={paymentAmount} onChangeText={setPaymentAmount} />
            <Text style={styles.fieldLabel}>Cash or bank account</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.paymentAccounts}
            >
              {paymentAccounts.map((account) => (
                <Pressable
                  key={account.syncUuid}
                  onPress={() => setPaymentAccountId(account.syncUuid)}
                  style={[
                    styles.paymentAccount,
                    paymentAccountId === account.syncUuid && styles.paymentAccountSelected,
                  ]}
                >
                  <Text numberOfLines={1} style={styles.paymentAccountText}>
                    {String(account.data.name ?? account.data.code ?? 'Account')} ·{' '}
                    {String(account.data.account_currency_code ?? baseCurrency)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <FormField
              label="Reference (optional)"
              value={paymentReference}
              onChangeText={setPaymentReference}
            />
            <FormField
              label="Notes (optional)"
              value={paymentNotes}
              onChangeText={setPaymentNotes}
              multiline
            />
            <Button
              label="Record payment online"
              loading={recordingPayment}
              onPress={() => void submitPayment()}
            />
          </View>
        ) : null}
      </Screen>

      <Modal
        visible={selector !== null}
        animationType="slide"
        onRequestClose={() => setSelector(null)}
      >
        <SafeAreaView style={styles.modal} edges={['top', 'bottom']}>
          <View style={styles.modalHeader}>
            <View style={styles.flex}>
              <Text style={styles.modalTitle}>{selectorTitle}</Text>
              <Text style={styles.modalSubtitle}>{selectorRows.length} available offline</Text>
            </View>
            <Pressable
              accessibilityLabel="Close selector"
              onPress={() => {
                setSelector(null);
                setShowQuickParty(false);
              }}
              style={styles.close}
            >
              <X size={21} color={colors.ink} />
            </Pressable>
          </View>
          <View style={styles.search}>
            <Search size={18} color={colors.inkMuted} />
            <TextInput
              autoFocus
              value={selectorSearch}
              onChangeText={setSelectorSearch}
              placeholder="Search name, code, email or phone"
              placeholderTextColor={colors.inkMuted}
              style={styles.searchInput}
            />
          </View>
          {selector === 'party' && partyKind ? (
            <View style={styles.quickWrap}>
              {showQuickParty ? (
                <View style={styles.quickCard}>
                  <Text style={styles.quickTitle}>Quick add {partyKind}</Text>
                  <FormField
                    label="Name"
                    value={quickParty.firstName}
                    onChangeText={(value) =>
                      setQuickParty((current) => ({ ...current, firstName: value }))
                    }
                  />
                  <FormField
                    label="Company (optional)"
                    value={quickParty.companyName}
                    onChangeText={(value) =>
                      setQuickParty((current) => ({ ...current, companyName: value }))
                    }
                  />
                  <View style={styles.twoColumns}>
                    <View style={styles.column}>
                      <FormField
                        label="Email"
                        value={quickParty.email}
                        onChangeText={(value) =>
                          setQuickParty((current) => ({ ...current, email: value }))
                        }
                        keyboardType="email-address"
                        autoCapitalize="none"
                      />
                    </View>
                    <View style={styles.column}>
                      <FormField
                        label="Phone"
                        value={quickParty.phone}
                        onChangeText={(value) =>
                          setQuickParty((current) => ({ ...current, phone: value }))
                        }
                        keyboardType="phone-pad"
                      />
                    </View>
                  </View>
                  <View style={styles.saveRow}>
                    <Button
                      label="Cancel"
                      variant="secondary"
                      onPress={() => setShowQuickParty(false)}
                      style={styles.saveButton}
                    />
                    <Button
                      label="Save locally"
                      loading={savingParty}
                      onPress={() => void saveQuickParty()}
                      style={styles.saveButton}
                    />
                  </View>
                </View>
              ) : (
                <Pressable onPress={() => setShowQuickParty(true)} style={styles.quickTrigger}>
                  <UserPlus size={18} color={colors.primary} />
                  <Text style={styles.quickTriggerText}>Quick add a new {partyKind}</Text>
                </Pressable>
              )}
            </View>
          ) : null}
          <FlatList
            data={selectorRows}
            keyExtractor={(item) => item.syncUuid}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.selectorList}
            renderItem={({ item }) => {
              const isParty = selector === 'party';
              const isProduct = selector === 'product';
              const title = isParty
                ? recordName(partyKind === 'vendor' ? 'vendors' : 'customers', item.data)
                : isProduct
                  ? recordName('products', item.data)
                  : String(item.data.name ?? item.data.code ?? 'Ledger account');
              const subtitle = isParty
                ? [item.data.email, item.data.phone].filter(Boolean).join(' · ') ||
                  'Available offline'
                : isProduct
                  ? `${String(item.data.sku ?? item.data.type ?? 'Item')} · ${money(Number(partyKind === 'vendor' ? (item.data.purchase_rate ?? 0) : (item.data.sales_rate ?? item.data.selling_price ?? 0)))}`
                  : [item.data.code, item.data.account_type].filter(Boolean).join(' · ');
              return (
                <Pressable
                  onPress={() => {
                    if (isParty) {
                      const preferred = String(item.data.currency ?? baseCurrency);
                      if (
                        !lines.length &&
                        (
                          bootstrap?.tenant.multi_currency?.enabled_currencies ?? [baseCurrency]
                        ).includes(preferred)
                      ) {
                        setCurrencyCode(preferred);
                        setCurrencyRate(null);
                        setCurrencyError(null);
                      }
                      setPartySyncUuid(item.syncUuid);
                      setSelector(null);
                      setSelectorSearch('');
                      touch();
                    } else if (isProduct) addProduct(item);
                    else addAdjustment(item);
                  }}
                  style={styles.selectorRow}
                >
                  <View style={styles.selectorIcon}>
                    {isProduct ? (
                      <PackagePlus size={19} color={colors.primary} />
                    ) : (
                      <Text style={styles.selectorInitial}>{title.charAt(0).toUpperCase()}</Text>
                    )}
                  </View>
                  <View style={styles.flex}>
                    <Text numberOfLines={1} style={styles.selectorName}>
                      {title}
                    </Text>
                    <Text numberOfLines={1} style={styles.selectorMeta}>
                      {subtitle}
                    </Text>
                  </View>
                  <Plus size={18} color={colors.primary} />
                </Pressable>
              );
            }}
            ListEmptyComponent={
              <View style={styles.selectorEmpty}>
                <Text style={styles.emptyTitle}>Nothing matched</Text>
                <Text style={styles.emptyText}>
                  Try a different search or sync fresh reference data.
                </Text>
              </View>
            }
          />
        </SafeAreaView>
      </Modal>
    </>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingBottom: 60 },
    flex: { flex: 1 },
    loading: { alignItems: 'center', paddingVertical: 90 },
    loadingText: { color: colors.inkMuted, fontSize: 12, marginTop: 13 },
    empty: { alignItems: 'center', paddingVertical: 90, paddingHorizontal: 30 },
    emptyTitle: {
      color: colors.ink,
      fontSize: 18,
      fontWeight: '900',
      textAlign: 'center',
      marginTop: 12,
    },
    emptyText: {
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
      marginTop: 6,
    },
    safetyCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      padding: 13,
      marginTop: 6,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.secondarySoft,
    },
    offlineCard: { backgroundColor: colors.warningSoft },
    safetyIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    safetyTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' },
    safetyText: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, marginTop: 3 },
    notice: {
      padding: 12,
      marginTop: 10,
      borderRadius: radius.md,
      backgroundColor: colors.warningSoft,
    },
    noticeText: { color: colors.warningInk, fontSize: 11, lineHeight: 17 },
    errorCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      padding: 13,
      marginTop: 10,
      borderRadius: radius.md,
      backgroundColor: colors.dangerSoft,
    },
    errorTitle: { color: colors.danger, fontSize: 12, fontWeight: '900' },
    errorText: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, marginTop: 3 },
    retry: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
    },
    retryText: { color: colors.danger, fontSize: 10, fontWeight: '900' },
    section: {
      color: colors.ink,
      fontSize: 16,
      fontWeight: '900',
      marginTop: 22,
      marginBottom: 10,
    },
    sectionHint: {
      color: colors.inkMuted,
      fontSize: 10,
      lineHeight: 15,
      marginTop: -7,
      marginBottom: 10,
    },
    sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    inlineAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 7,
      marginTop: 14,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    inlineActionText: { color: colors.primary, fontSize: 10, fontWeight: '900' },
    typeChoices: { gap: 9, paddingBottom: 4 },
    typeChoice: {
      minWidth: 132,
      maxWidth: 190,
      paddingHorizontal: 13,
      paddingVertical: 11,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    typeChoiceSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    typeName: { color: colors.ink, fontSize: 12, fontWeight: '800' },
    typeNameSelected: { color: colors.primary },
    typeMeta: { color: colors.inkMuted, fontSize: 9, marginTop: 3 },
    selectCard: {
      minHeight: 68,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      padding: 13,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    selectCardChosen: { borderColor: colors.secondary },
    selectIcon: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: colors.primarySoft,
    },
    selectTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
    selectMeta: { color: colors.inkMuted, fontSize: 9, marginTop: 4 },
    card: {
      padding: 15,
      paddingBottom: 1,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    narrationInput: { height: 72, minHeight: 72 },
    optionalSectionToggle: {
      minHeight: 68,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 15,
      paddingVertical: 12,
      marginTop: 22,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    optionalSectionTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' },
    optionalSectionHint: { color: colors.inkMuted, fontSize: 10, marginTop: 4 },
    optionalSectionIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    twoColumns: { flexDirection: 'row', gap: 10 },
    column: { flex: 1, minWidth: 0 },
    lineCard: {
      padding: 15,
      marginBottom: 11,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    lineHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
    lineNumber: {
      width: 30,
      height: 30,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
      backgroundColor: colors.primarySoft,
    },
    lineNumberText: { color: colors.primary, fontSize: 11, fontWeight: '900' },
    lineName: { color: colors.ink, fontSize: 13, fontWeight: '900' },
    lineMeta: { color: colors.primary, fontSize: 10, fontWeight: '700', marginTop: 3 },
    lineError: { color: colors.danger, fontSize: 10, marginTop: -5, marginBottom: 6 },
    addEmpty: {
      alignItems: 'center',
      padding: 28,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.primary,
      borderRadius: radius.lg,
      backgroundColor: colors.primarySoft,
    },
    addEmptyTitle: { color: colors.primary, fontSize: 14, fontWeight: '900', marginTop: 9 },
    addEmptyText: {
      color: colors.inkMuted,
      fontSize: 10,
      lineHeight: 15,
      textAlign: 'center',
      marginTop: 4,
    },
    adjustmentCard: {
      padding: 14,
      paddingBottom: 0,
      marginBottom: 9,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    adjustmentHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    adjustmentName: { flex: 1, color: colors.ink, fontSize: 12, fontWeight: '800' },
    totalsCard: {
      padding: 17,
      marginTop: 20,
      borderRadius: radius.lg,
      backgroundColor: colors.primarySoft,
    },
    totalRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginBottom: 10 },
    totalLabel: { color: colors.inkMuted, fontSize: 11 },
    totalAmount: { color: colors.ink, fontSize: 11, fontWeight: '800' },
    grandTotal: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingTop: 13,
      marginTop: 3,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.primary,
    },
    grandLabel: { color: colors.primary, fontSize: 14, fontWeight: '900' },
    grandAmount: { color: colors.primary, fontSize: 21, fontWeight: '900' },
    formError: {
      color: colors.danger,
      fontSize: 11,
      lineHeight: 17,
      textAlign: 'center',
      marginTop: 12,
    },
    vatCard: { padding: 15, borderRadius: radius.lg, backgroundColor: colors.surface },
    vatToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    vatTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
    vatHelp: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 3 },
    vatEmpty: { gap: 10, marginTop: 11 },
    vatWarning: { color: colors.warningInk, fontSize: 10, lineHeight: 15 },
    taxChoices: { gap: 8, paddingTop: 9, paddingBottom: 15 },
    taxChoice: {
      minWidth: 130,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.canvas,
    },
    taxChoiceSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    taxChoiceName: { color: colors.ink, fontSize: 11, fontWeight: '800' },
    taxChoiceNameSelected: { color: colors.primary },
    taxChoiceMeta: {
      color: colors.inkMuted,
      fontSize: 9,
      marginTop: 3,
      textTransform: 'capitalize',
    },
    vatAppliesChoices: { flexDirection: 'row', gap: 8, marginBottom: 11 },
    vatAppliesChoice: {
      flex: 1,
      minHeight: 42,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.canvas,
    },
    vatAppliesChoiceSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    vatAppliesText: { color: colors.inkMuted, fontSize: 9, fontWeight: '800', textAlign: 'center' },
    vatAppliesTextSelected: { color: colors.primary },
    taxHint: { color: colors.inkMuted, fontSize: 9, lineHeight: 14 },
    saveArea: { marginTop: 18 },
    saveRow: { flexDirection: 'row', gap: 10 },
    saveButton: { flex: 1 },
    postNew: {
      minHeight: 46,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      marginTop: 10,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
    },
    postNewText: { color: colors.primary, fontSize: 11, fontWeight: '900' },
    saveHelp: {
      color: colors.inkMuted,
      fontSize: 9,
      lineHeight: 14,
      textAlign: 'center',
      marginTop: 8,
    },
    secondaryButton: { marginTop: 12 },
    paymentCard: {
      padding: 16,
      paddingBottom: 18,
      marginTop: 16,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    paymentTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' },
    paymentHelp: {
      color: colors.inkMuted,
      fontSize: 10,
      lineHeight: 15,
      marginTop: 4,
      marginBottom: 14,
    },
    fieldLabel: { color: colors.ink, fontSize: 12, fontWeight: '700', marginBottom: 8 },
    paymentAccounts: { gap: 8, paddingBottom: 14 },
    paymentAccount: {
      maxWidth: 170,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.pill,
      backgroundColor: colors.canvas,
    },
    paymentAccountSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    paymentAccountText: { color: colors.ink, fontSize: 10, fontWeight: '700' },
    modal: { flex: 1, backgroundColor: colors.canvas },
    modalHeader: {
      minHeight: 76,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 20,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    modalTitle: { color: colors.ink, fontSize: 20, fontWeight: '900' },
    modalSubtitle: { color: colors.inkMuted, fontSize: 10, marginTop: 3 },
    close: {
      width: 42,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: colors.canvas,
    },
    search: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      margin: 15,
      marginBottom: 8,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    searchInput: { flex: 1, color: colors.ink, fontSize: 14 },
    quickWrap: { paddingHorizontal: 15, paddingBottom: 8 },
    quickTrigger: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
    },
    quickTriggerText: { color: colors.primary, fontSize: 11, fontWeight: '900' },
    quickCard: {
      padding: 15,
      paddingBottom: 16,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    quickTitle: { color: colors.ink, fontSize: 15, fontWeight: '900', marginBottom: 13 },
    selectorList: { padding: 15, paddingTop: 7, paddingBottom: 34, gap: 8 },
    selectorRow: {
      minHeight: 68,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      padding: 12,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    selectorIcon: {
      width: 42,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: colors.primarySoft,
    },
    selectorInitial: { color: colors.primary, fontSize: 15, fontWeight: '900' },
    selectorName: { color: colors.ink, fontSize: 13, fontWeight: '800' },
    selectorMeta: { color: colors.inkMuted, fontSize: 9, marginTop: 4 },
    selectorEmpty: { alignItems: 'center', paddingVertical: 70 },
    selectorEmptyText: { color: colors.inkMuted, fontSize: 11, paddingVertical: 12 },
    referenceEmpty: {
      minWidth: 285,
      padding: 13,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    referenceRefresh: {
      minHeight: 38,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      paddingHorizontal: 13,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
    },
    referenceRefreshDisabled: { opacity: 0.55 },
    referenceRefreshText: { color: colors.primary, fontSize: 11, fontWeight: '900' },
  });
