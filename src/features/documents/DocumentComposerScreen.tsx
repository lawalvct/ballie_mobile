import { apiClient, getApiErrorMessage, tenantApiPath } from '@/api/client';
import {
  roundCurrency,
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
  Cloud,
  CloudOff,
  Download,
  FileText,
  FilePenLine,
  LockKeyhole,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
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

import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AmountField } from '@/components/ui/AmountField';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { Screen } from '@/components/ui/Screen';
import {
  getRecord,
  listAllRecords,
  listOutbox,
  retryFailedOutbox,
  saveOfflineCreateOnlyRecord,
  saveOfflineRecord,
  type LocalRecord,
} from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import {
  localCalendarDate,
  parseFiniteDecimal,
  roundToTwoDecimals,
} from '@/features/documents/invoice-draft';
import {
  canCreateMobileParty,
  canCreateMobileQuotation,
} from '@/features/documents/invoice-permissions';
import {
  cleanupOfflineInvoicePdfCacheUri,
  generateOfflineInvoicePdf,
  saveOfflineInvoicePdf,
  shareOfflineInvoicePdf,
} from '@/features/documents/offline-invoice-pdf';
import {
  buildOfflineQuotationDocument,
  renderOfflineQuotationHtml,
  safeQuotationPdfFilename,
} from '@/features/documents/quotation-offline-document';
import {
  buildQuotationSyncPayload,
  type QuotationDraftIssue,
  type QuotationDraftLine,
  type QuotationVatAppliesTo,
} from '@/features/documents/quotation-draft';
import {
  downloadOfficialQuotationPdf,
  quotationPdfFileName,
} from '@/features/documents/quotation-pdf';
import { recordName } from '@/features/records/record-config';
import { loadCachedCompanyLogoDataUri } from '@/storage/company-logo-cache';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { toCalendarDate } from '@/utils/calendar-date';
import { DateField } from '@/components/ui/DateField';

type SelectorKind = 'party' | 'product' | null;
type PartyKind = 'customer' | 'vendor';
type QuotationPdfAction = 'download' | 'share' | null;

type ComposerLine = QuotationDraftLine & {
  key: string;
  name: string;
  serverTotal?: number;
};

type QuickParty = {
  firstName: string;
  companyName: string;
  email: string;
  phone: string;
};

const emptyQuickParty: QuickParty = {
  firstName: '',
  companyName: '',
  email: '',
  phone: '',
};

const documentTitles = ['Quotation', 'Proposal', 'Proforma Invoice', 'Estimate'] as const;
const VAT_RATE = 7.5;

function defaultExpiryDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 30);
  return localCalendarDate(date);
}

function provisionalNumber(): string {
  return `MOB-QT-${Date.now().toString(36).toUpperCase()}-${Crypto.randomUUID()
    .slice(0, 4)
    .toUpperCase()}`;
}

function recordMatchesReference(record: LocalRecord, reference: unknown): boolean {
  if (reference === null || reference === undefined || String(reference) === '') return false;
  const expected = String(reference);
  return (
    record.syncUuid === expected ||
    record.serverId === expected ||
    (record.data.id !== null && record.data.id !== undefined && String(record.data.id) === expected)
  );
}

function findByReference(records: LocalRecord[], reference: unknown): LocalRecord | undefined {
  return records.find((record) => recordMatchesReference(record, reference));
}

function finiteMoney(value: unknown): number | null {
  const parsed = parseFiniteDecimal(typeof value === 'number' ? value : String(value ?? ''));
  if (parsed === null || !Number.isFinite(parsed)) return null;
  return roundToTwoDecimals(parsed);
}

function lineAmount(line: ComposerLine): number | null {
  const quantity = parseFiniteDecimal(line.quantity);
  const rate = parseFiniteDecimal(line.rate);
  if (quantity === null || quantity <= 0 || rate === null || rate < 0) return null;
  const amount = quantity * rate;
  return Number.isFinite(amount) ? roundToTwoDecimals(amount) : null;
}

export function DocumentComposerScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ syncUuid?: string }>();
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const syncState = useSyncStore((state) => state.status);
  const lastSyncedAt = useSyncStore((state) => state.lastSyncedAt);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const quotationAccess = {
    sessionRole: session?.user.role,
    bootstrapRole: bootstrap?.user.role,
    permissions: bootstrap?.permissions,
    pushableTables: bootstrap?.sync.pushable_tables,
  };
  const canPushQuotation = canCreateMobileQuotation(quotationAccess);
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
  const [customers, setCustomers] = useState<LocalRecord[]>([]);
  const [vendors, setVendors] = useState<LocalRecord[]>([]);
  const [products, setProducts] = useState<LocalRecord[]>([]);
  const [partyKind, setPartyKind] = useState<PartyKind>('customer');
  const [partySyncUuid, setPartySyncUuid] = useState('');
  const [quotationDate, setQuotationDate] = useState(localCalendarDate);
  const [expiryDate, setExpiryDate] = useState(defaultExpiryDate);
  const [referenceNumber, setReferenceNumber] = useState('');
  const [subject, setSubject] = useState('');
  const [documentTitle, setDocumentTitle] = useState<string>('Quotation');
  const [termsAndConditions, setTermsAndConditions] = useState('');
  const [notes, setNotes] = useState('');
  const [termsAndNotesExpanded, setTermsAndNotesExpanded] = useState(false);
  const [vatEnabled, setVatEnabled] = useState(false);
  const [vatAppliesTo, setVatAppliesTo] = useState<QuotationVatAppliesTo>('items');
  const [lines, setLines] = useState<ComposerLine[]>([]);
  const [clientNumber, setClientNumber] = useState(provisionalNumber);
  const [issues, setIssues] = useState<QuotationDraftIssue[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [selector, setSelector] = useState<SelectorKind>(null);
  const [selectorSearch, setSelectorSearch] = useState('');
  const [showQuickParty, setShowQuickParty] = useState(false);
  const [quickParty, setQuickParty] = useState<QuickParty>(emptyQuickParty);
  const [savingParty, setSavingParty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pdfAction, setPdfAction] = useState<QuotationPdfAction>(null);

  const canEdit = canPushQuotation && !recordMissing && record?.syncStatus !== 'synced';

  useEffect(() => {
    if (!scopeKey) {
      const timer = setTimeout(() => setLoading(false), 0);
      return () => clearTimeout(timer);
    }
    let active = true;
    void (async () => {
      const [customerRows, vendorRows, productRows, quotationItemRows, found, outbox] =
        await Promise.all([
          listAllRecords(scopeKey, 'customers'),
          listAllRecords(scopeKey, 'vendors'),
          listAllRecords(scopeKey, 'products'),
          params.syncUuid
            ? listAllRecords(scopeKey, 'quotation_items')
            : Promise.resolve<LocalRecord[]>([]),
          params.syncUuid
            ? getRecord(scopeKey, 'quotations', params.syncUuid)
            : Promise.resolve<LocalRecord | null>(null),
          listOutbox(scopeKey),
        ]);
      if (!active) return;

      setCustomers(customerRows);
      setVendors(vendorRows);
      setProducts(productRows);
      setRecord(found);
      setRecordMissing(Boolean(params.syncUuid && !found));
      setSyncError(
        outbox.find((item) => item.table === 'quotations' && item.syncUuid === params.syncUuid)
          ?.error ?? null,
      );

      if (found) {
        const customer = findByReference(
          customerRows,
          found.data.customer_sync_uuid ?? found.data.customer_id,
        );
        const vendor = findByReference(
          vendorRows,
          found.data.vendor_sync_uuid ?? found.data.vendor_id,
        );
        const nextPartyKind: PartyKind = vendor ? 'vendor' : 'customer';
        setPartyKind(nextPartyKind);
        setPartySyncUuid(
          vendor?.syncUuid ??
            customer?.syncUuid ??
            String(found.data.vendor_sync_uuid ?? found.data.customer_sync_uuid ?? ''),
        );
        setCurrencyCode(savedDocumentCurrency(found.data, baseCurrency));
        setCurrencyRate((found.data.currency_snapshot as DocumentCurrencySnapshot) ?? null);
        setQuotationDate(toCalendarDate(found.data.quotation_date ?? localCalendarDate()));
        setExpiryDate(toCalendarDate(found.data.expiry_date));
        setReferenceNumber(String(found.data.reference_number ?? ''));
        setSubject(String(found.data.subject ?? ''));
        setDocumentTitle(String(found.data.document_title ?? 'Quotation'));
        setTermsAndConditions(String(found.data.terms_and_conditions ?? ''));
        setNotes(String(found.data.notes ?? ''));
        setVatEnabled(
          found.data.vat_enabled === true ||
            Number(found.data.tax_amount ?? found.data.vat_amount ?? 0) > 0,
        );
        setVatAppliesTo(
          found.data.vat_applies_to === 'items_and_charges' ? 'items_and_charges' : 'items',
        );
        setClientNumber(
          String(
            found.data.client_quotation_number ??
              found.data.quotation_number ??
              provisionalNumber(),
          ),
        );

        const embeddedItems = Array.isArray(found.data.items)
          ? (found.data.items as Record<string, unknown>[]).map((data) => ({ data }))
          : [];
        const quotationReferences = new Set(
          [found.serverId, found.data.id, found.syncUuid]
            .filter((value) => value !== null && value !== undefined && String(value) !== '')
            .map(String),
        );
        const pulledItems = quotationItemRows
          .filter((item) =>
            quotationReferences.has(
              String(item.data.quotation_id ?? item.data.quotation_sync_uuid ?? ''),
            ),
          )
          .sort(
            (left, right) => Number(left.data.sort_order ?? 0) - Number(right.data.sort_order ?? 0),
          )
          .map((item) => ({ data: item.data, syncUuid: item.syncUuid }));
        const rawItems = embeddedItems.length ? embeddedItems : pulledItems;

        setLines(
          rawItems.map((item) => {
            const data = item.data;
            const product = findByReference(productRows, data.product_sync_uuid ?? data.product_id);
            const storedTotal = finiteMoney(data.total);
            return {
              key: 'syncUuid' in item ? String(item.syncUuid) : Crypto.randomUUID(),
              productSyncUuid: product?.syncUuid ?? String(data.product_sync_uuid ?? ''),
              name: String(
                data.name ??
                  data.product_name ??
                  (product ? recordName('products', product.data) : 'Product or service'),
              ),
              description: String(
                data.description ??
                  data.product_name ??
                  (product ? (product.data.description ?? product.data.name ?? '') : ''),
              ),
              quantity: String(data.quantity ?? 1),
              rate: String(
                (found.data.currency_snapshot as { items?: Record<string, unknown>[] } | undefined)
                  ?.items?.[rawItems.indexOf(item)]?.rate ??
                  data.rate ??
                  0,
              ),
              discount: String(data.discount ?? 0),
              tax: String(data.tax ?? 0),
              isTaxInclusive: data.is_tax_inclusive === true,
              ...(storedTotal !== null ? { serverTotal: storedTotal } : {}),
            };
          }),
        );
      }
      setLoading(false);
    })().catch((error: unknown) => {
      if (!active) return;
      setLoading(false);
      Alert.alert(
        'Quotation unavailable',
        error instanceof Error ? error.message : 'Local quotation data could not be loaded.',
      );
    });
    return () => {
      active = false;
    };
  }, [baseCurrency, params.syncUuid, scopeKey]);

  useEffect(() => {
    if (loading || !scopeKey || !lastSyncedAt) return;
    let active = true;
    void Promise.all([
      listAllRecords(scopeKey, 'customers'),
      listAllRecords(scopeKey, 'vendors'),
      listAllRecords(scopeKey, 'products'),
    ])
      .then(([customerRows, vendorRows, productRows]) => {
        if (!active) return;
        setCustomers(customerRows);
        setVendors(vendorRows);
        setProducts(productRows);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [lastSyncedAt, loading, scopeKey]);

  const partyRows = partyKind === 'vendor' ? vendors : customers;
  const selectedParty = partyRows.find((item) => item.syncUuid === partySyncUuid) ?? null;
  const selectedPartyName = selectedParty
    ? recordName(partyKind === 'vendor' ? 'vendors' : 'customers', selectedParty.data)
    : String(
        record?.data.vendor_name ?? record?.data.customer_name ?? record?.data.party_name ?? '',
      );
  const selectedPartyMeta = selectedParty
    ? String(
        selectedParty.data.email ??
          selectedParty.data.phone ??
          selectedParty.data.mobile ??
          'Saved contact',
      )
    : 'Choose or create a contact';

  const availableProducts = useMemo(
    () =>
      products.filter(
        (product) => product.data.is_active !== false && product.data.is_saleable !== false,
      ),
    [products],
  );

  const selectorRows = useMemo(() => {
    const needle = selectorSearch.trim().toLocaleLowerCase();
    const source = selector === 'product' ? availableProducts : partyRows;
    if (!needle) return source;
    return source.filter((item) =>
      Object.values(item.data).some(
        (value) =>
          (typeof value === 'string' || typeof value === 'number') &&
          String(value).toLocaleLowerCase().includes(needle),
      ),
    );
  }, [availableProducts, partyRows, selector, selectorSearch]);

  useEffect(() => {
    if (
      !session ||
      loading ||
      record?.syncStatus === 'synced' ||
      currencyCode === baseCurrency
    )
      return;
    let active = true;
    void apiClient
      .get<DocumentCurrencySnapshot>(
        tenantApiPath(session.tenant.slug, 'accounting/currency/rate'),
        { params: { currency: currencyCode, date: quotationDate } },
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
            'Reconnect to verify the dated exchange rate before queuing this quotation.',
          );
      });
    return () => {
      active = false;
    };
  }, [
    session,
    loading,
    record?.syncStatus,
    currencyCode,
    baseCurrency,
    quotationDate,
    lastSyncedAt,
  ]);

  const totals = useMemo(() => {
    const calculated = lines.map((line) => {
      const amount = lineAmount(line);
      return amount === null
        ? null
        : roundCurrency(
            (Math.round(Number(line.quantity) * 1e4) / 1e4) *
              (Math.round(Number(line.rate) * 1e6) / 1e6),
            currencyCode,
          );
    });
    const valid = calculated.every((amount): amount is number => amount !== null);
    const localSubtotal = valid
      ? roundToTwoDecimals(calculated.reduce((sum, amount) => sum + amount, 0))
      : null;
    const localVat =
      localSubtotal === null
        ? null
        : vatEnabled
          ? roundCurrency((localSubtotal * VAT_RATE) / 100, currencyCode)
          : 0;
    const localTotal =
      localSubtotal === null || localVat === null
        ? null
        : roundToTwoDecimals(localSubtotal + localVat);

    if (record?.syncStatus === 'synced') {
      return {
        subtotal:
          finiteMoney(
            (record.data.currency_snapshot as Record<string, unknown> | undefined)?.subtotal ??
              record.data.subtotal,
          ) ?? localSubtotal,
        vat:
          finiteMoney(
            (record.data.currency_snapshot as Record<string, unknown> | undefined)?.tax_amount ??
              record.data.tax_amount ??
              record.data.vat_amount,
          ) ?? localVat,
        total:
          finiteMoney(
            (record.data.currency_snapshot as Record<string, unknown> | undefined)?.total_amount ??
              record.data.total_amount,
          ) ?? localTotal,
      };
    }
    return { subtotal: localSubtotal, vat: localVat, total: localTotal };
  }, [currencyCode, lines, record, vatEnabled]);

  const money = (value: number | null | undefined) =>
    `${currency}${Number(value ?? 0).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const changePartyKind = (next: PartyKind) => {
    if (next === partyKind) return;
    setPartyKind(next);
    setPartySyncUuid('');
    setIssues([]);
  };

  const addProduct = (product: LocalRecord) => {
    setLines((current) => {
      const existing = current.find((line) => line.productSyncUuid === product.syncUuid);
      if (existing) {
        return current.map((line) =>
          line.productSyncUuid === product.syncUuid
            ? {
                ...line,
                quantity: String((parseFiniteDecimal(line.quantity) ?? 0) + 1),
                serverTotal: undefined,
              }
            : line,
        );
      }
      return [
        ...current,
        {
          key: Crypto.randomUUID(),
          productSyncUuid: product.syncUuid,
          name: recordName('products', product.data),
          description: String(product.data.description ?? product.data.name ?? ''),
          quantity: '1',
          rate: String(
            Number(product.data.sales_rate ?? product.data.selling_price ?? product.data.mrp ?? 0) /
              Number(currencyRate?.exchange_rate ?? 1),
          ),
          discount: '0',
          tax: '0',
          isTaxInclusive: false,
        },
      ];
    });
    setSelector(null);
    setSelectorSearch('');
    setIssues([]);
  };

  const changeLine = (index: number, key: 'description' | 'quantity' | 'rate', value: string) => {
    setLines((current) =>
      current.map((line, position) =>
        position === index ? { ...line, [key]: value, serverTotal: undefined } : line,
      ),
    );
    if (issues.length) setIssues([]);
  };

  const saveQuickParty = async () => {
    if (!scopeKey) return;
    const firstName = quickParty.firstName.trim() || quickParty.companyName.trim();
    if (!firstName) {
      Alert.alert('Name required', `Enter a ${partyKind} name or company name.`);
      return;
    }
    const table = partyKind === 'vendor' ? 'vendors' : 'customers';
    if (!canCreateMobileParty(quotationAccess, table)) {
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
      setSelectorSearch('');
      setIssues([]);
    } catch (error) {
      Alert.alert('Party not saved', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSavingParty(false);
    }
  };

  const resetForAnother = () => {
    setRecord(null);
    setRecordMissing(false);
    setPartyKind('customer');
    setPartySyncUuid('');
    setQuotationDate(localCalendarDate());
    setExpiryDate(defaultExpiryDate());
    setReferenceNumber('');
    setSubject('');
    setDocumentTitle('Quotation');
    setTermsAndConditions('');
    setNotes('');
    setTermsAndNotesExpanded(false);
    setVatEnabled(false);
    setVatAppliesTo('items');
    setLines([]);
    setClientNumber(provisionalNumber());
    setIssues([]);
    setSyncError(null);
  };

  const submit = async (createAnother = false) => {
    if (!scopeKey || !canEdit) return;
    if (currencyCode !== baseCurrency && (!currencyRate || currencyError)) {
      Alert.alert('Review exchange rate', currencyError ?? 'Reconnect to review a dated rate.');
      return;
    }
    const built = buildQuotationSyncPayload({
      transactionCurrencyCode: currencyCode,
      reviewedCurrencyRateId: currencyRate?.currency_rate_id,
      quotationDate,
      expiryDate,
      ...(partyKind === 'vendor'
        ? { vendorSyncUuid: partySyncUuid }
        : { customerSyncUuid: partySyncUuid }),
      referenceNumber,
      subject,
      documentTitle,
      termsAndConditions,
      notes,
      vatEnabled,
      vatAppliesTo,
      lines,
      provisionalNumber: clientNumber,
    });
    if (!built.ok) {
      setIssues(built.issues);
      Alert.alert(
        'Check quotation details',
        built.issues[0]?.message ?? 'Complete the required fields.',
      );
      return;
    }

    const localPayload: Record<string, unknown> = {
      ...built.payload,
      party_type: partyKind,
      party_name: selectedPartyName,
      ...(partyKind === 'vendor'
        ? { vendor_name: selectedPartyName }
        : { customer_name: selectedPartyName }),
      subtotal: totals.subtotal,
      tax_amount: totals.vat,
      total_amount: totals.total,
      items: built.payload.items.map((item, index) => ({
        ...item,
        name: lines[index]?.name ?? item.description,
        product_name: lines[index]?.name ?? item.description,
        total: lineAmount(lines[index]),
      })),
    };

    setSaving(true);
    setIssues([]);
    try {
      const syncUuid = await saveOfflineCreateOnlyRecord({
        scopeKey,
        table: 'quotations',
        data: localPayload,
        syncUuid: record?.syncUuid,
      });
      await sync();
      const [saved, outbox] = await Promise.all([
        getRecord(scopeKey, 'quotations', syncUuid),
        listOutbox(scopeKey),
      ]);
      const queued = outbox.find(
        (item) => item.table === 'quotations' && item.syncUuid === syncUuid,
      );
      if (createAnother) resetForAnother();

      if (saved?.syncStatus === 'synced') {
        const official = String(
          saved.data.quotation_number ??
            saved.data.official_quotation_number ??
            'assigned by the server',
        );
        Alert.alert(
          'Quotation draft synced',
          `Official number: ${official}. No accounting or stock entry was created.`,
          createAnother ? undefined : [{ text: 'Done', onPress: () => router.back() }],
        );
      } else if (saved?.syncStatus === 'failed' || saved?.syncStatus === 'conflict') {
        Alert.alert(
          'Saved, but sync needs attention',
          queued?.error ??
            'The quotation is safe on this device. Open it from the quotation list to correct and retry it.',
          createAnother ? undefined : [{ text: 'View list', onPress: () => router.back() }],
        );
      } else {
        Alert.alert(
          'Quotation draft saved offline',
          'The quotation is safe on this device and will receive its official number when connection returns.',
          createAnother ? undefined : [{ text: 'Done', onPress: () => router.back() }],
        );
      }
    } catch (error) {
      Alert.alert(
        'Quotation not saved',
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
        getRecord(scopeKey, 'quotations', record.syncUuid),
        listOutbox(scopeKey),
      ]);
      setRecord(updated);
      const queued = outbox.find(
        (item) => item.table === 'quotations' && item.syncUuid === record.syncUuid,
      );
      setSyncError(queued?.error ?? null);
      Alert.alert(
        updated?.syncStatus === 'synced' ? 'Quotation synced' : 'Still needs attention',
        queued?.error ?? 'The server accepted this quotation draft.',
      );
    } finally {
      setSaving(false);
    }
  };

  const runQuotationPdfAction = async (action: Exclude<QuotationPdfAction, null>) => {
    if (!session || !scopeKey || !record || pdfAction) return;

    let temporaryUri: string | null = null;
    setPdfAction(action);
    try {
      const generateLocalPdf = async () => {
        const logoDataUri = await loadCachedCompanyLogoDataUri(scopeKey);
        const localRecord: LocalRecord = {
          ...record,
          data: {
            ...record.data,
            quotation_date: quotationDate,
            expiry_date: expiryDate || null,
            reference_number: referenceNumber || null,
            subject: subject || null,
            document_title: documentTitle,
            terms_and_conditions: termsAndConditions || null,
            notes: notes || null,
            party_type: partyKind,
            party_name: selectedPartyName,
            ...(partyKind === 'vendor'
              ? {
                  vendor_sync_uuid: partySyncUuid,
                  vendor_name: selectedPartyName,
                  customer_sync_uuid: null,
                }
              : {
                  customer_sync_uuid: partySyncUuid,
                  customer_name: selectedPartyName,
                  vendor_sync_uuid: null,
                }),
            vat_enabled: vatEnabled,
            subtotal: totals.subtotal,
            tax_amount: totals.vat,
            total_amount: totals.total,
            items: lines.map((line) => ({
              product_sync_uuid: line.productSyncUuid,
              name: line.name,
              product_name: line.name,
              description: line.description,
              quantity: line.quantity,
              rate: line.rate,
              discount: 0,
              tax: 0,
              is_tax_inclusive: false,
            })),
          },
        };
        const localDocument = buildOfflineQuotationDocument({
          record: localRecord,
          customers,
          vendors,
          products,
          companyName: bootstrap?.tenant.name ?? session.tenant.name,
          companyLogoDataUri: logoDataUri,
          currencySymbol: currency,
        });
        const html = renderOfflineQuotationHtml(localDocument);
        return generateOfflineInvoicePdf({
          html,
          fileName: safeQuotationPdfFilename(localDocument),
        });
      };

      const officialPdfRequest =
        record.syncStatus === 'synced' && record.serverId
          ? () =>
              downloadOfficialQuotationPdf({
                tenantSlug: session.tenant.slug,
                quotationServerId: record.serverId!,
                fileName: quotationPdfFileName({
                  documentTitle: record.data.document_title ?? documentTitle,
                  quotationNumber:
                    record.data.display_number ??
                    record.data.quotation_number ??
                    record.data.official_quotation_number ??
                    clientNumber,
                }),
                tokenType: session.tokenType,
                token: session.token,
              })
          : null;
      const pdf = officialPdfRequest
        ? await officialPdfRequest().catch(() => generateLocalPdf())
        : await generateLocalPdf();
      temporaryUri = pdf.uri;

      if (action === 'share') {
        await shareOfflineInvoicePdf(pdf);
        return;
      }

      const result = await saveOfflineInvoicePdf(pdf);
      if (result.status === 'saved') {
        Alert.alert('Quotation PDF saved', `${pdf.fileName} was saved in the folder you selected.`);
      } else if (result.status === 'cancelled') {
        Alert.alert('Save cancelled', 'No quotation file was written.');
      } else {
        Alert.alert('Save sheet opened', 'Choose where you want to keep the quotation PDF.');
      }
    } catch (error) {
      Alert.alert(
        action === 'share' ? 'Could not share quotation' : 'Could not download quotation',
        getApiErrorMessage(error),
      );
    } finally {
      if (temporaryUri) {
        await cleanupOfflineInvoicePdfCacheUri(temporaryUri).catch(() => false);
      }
      setPdfAction(null);
    }
  };

  if (loading) {
    return (
      <Screen>
        <AppHeader back title="Quotation" subtitle="Loading saved data" />
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Preparing quotation...</Text>
        </View>
      </Screen>
    );
  }

  if (recordMissing) {
    return (
      <Screen>
        <AppHeader back title="Quotation not found" />
        <View style={styles.empty}>
          <AlertCircle size={36} color={colors.danger} />
          <Text style={styles.emptyTitle}>This local quotation is unavailable</Text>
          <Text style={styles.emptyText}>Return to the quotation list and refresh.</Text>
        </View>
      </Screen>
    );
  }

  const headerNumber = record
    ? String(
        record.data.display_number ??
          record.data.quotation_number ??
          record.data.official_quotation_number ??
          record.data.client_quotation_number ??
          'Mobile quotation',
      )
    : 'New quotation';
  const selectorTitle = selector === 'product' ? 'Add product or service' : `Choose ${partyKind}`;
  const formIssue = issues[0]?.message ?? null;
  const canQuickAddParty = canCreateMobileParty(
    quotationAccess,
    partyKind === 'vendor' ? 'vendors' : 'customers',
  );

  return (
    <>
      <Screen contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AppHeader
          back
          title={headerNumber}
          subtitle={record ? documentTitle : 'Create a draft quotation'}
          action={record ? <SyncStatusBadge status={record.syncStatus} /> : undefined}
        />

        <ScrollView horizontal>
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
              }}
              style={styles.modeChip}
            >
              <Text style={styles.modeText}>
                {currencyCode === code ? '✓ ' : ''}
                {code}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <Text style={styles.modeText}>
          {currencyCode === baseCurrency
            ? `Accounting currency: ${baseCurrency}`
            : (currencyError ??
              (currencyRate
                ? `1 ${currencyCode} = ${currencyRate.exchange_rate} ${baseCurrency} · ${currencyRate.exchange_rate_date}`
                : 'Reviewing dated rate…'))}
        </Text>
        <View style={styles.modeRow}>
          <View style={styles.modeChip}>
            <FilePenLine size={14} color={colors.primary} />
            <Text style={styles.modeText}>
              {record
                ? String(record.data.status ?? 'draft').replace(/\b\w/g, (letter) =>
                    letter.toLocaleUpperCase(),
                  )
                : 'Draft only'}
            </Text>
          </View>
          <View style={styles.modeChip}>
            <ShieldCheck size={14} color={colors.secondary} />
            <Text style={styles.modeText}>No posting</Text>
          </View>
          {syncState === 'offline' ? (
            <View style={[styles.modeChip, styles.modeOffline]}>
              <CloudOff size={14} color={colors.warningInk} />
              <Text style={[styles.modeText, styles.modeOfflineText]}>Offline</Text>
            </View>
          ) : syncState === 'syncing' ? (
            <View style={styles.modeChip}>
              <Cloud size={14} color={colors.primary} />
              <Text style={styles.modeText}>Syncing</Text>
            </View>
          ) : null}
        </View>

        {!canEdit ? (
          <View style={styles.notice}>
            <LockKeyhole size={15} color={colors.warningInk} />
            <Text style={styles.noticeText}>
              {canPushQuotation ? 'View only' : 'Quotation creation is not permitted.'}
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
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={() => void retrySync()}
              style={styles.retry}
            >
              <RefreshCw size={14} color={colors.danger} />
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        <Text style={styles.section}>Document title</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.typeChoices}
        >
          {documentTitles.map((title) => {
            const selected = documentTitle === title;
            return (
              <Pressable
                key={title}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                disabled={!canEdit}
                onPress={() => {
                  setDocumentTitle(title);
                  setIssues([]);
                }}
                style={[styles.typeChoice, selected && styles.typeChoiceSelected]}
              >
                <Text style={[styles.typeName, selected && styles.typeNameSelected]}>{title}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.sectionRow}>
          <Text style={styles.section}>Party</Text>
          {canEdit ? (
            <Pressable onPress={() => setSelector('party')} style={styles.inlineAction}>
              <Search size={15} color={colors.primary} />
              <Text style={styles.inlineActionText}>Find or add</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.partyKinds}>
          {(['customer', 'vendor'] as const).map((value) => {
            const selected = partyKind === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                disabled={!canEdit}
                onPress={() => changePartyKind(value)}
                style={[styles.partyKind, selected && styles.partyKindSelected]}
              >
                <Text style={[styles.partyKindText, selected && styles.partyKindTextSelected]}>
                  {value === 'vendor' ? 'Vendor' : 'Customer'}
                </Text>
              </Pressable>
            );
          })}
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
            <Text style={styles.selectTitle}>{selectedPartyName || `Choose a ${partyKind}`}</Text>
            <Text style={styles.selectMeta}>{selectedPartyMeta}</Text>
          </View>
          {canEdit ? <ChevronDown size={18} color={colors.inkMuted} /> : null}
        </Pressable>

        <Text style={styles.section}>Quotation details</Text>
        <View style={styles.card}>
          <View style={styles.twoColumns}>
            <View style={styles.column}>
              <DateField
                variant="form"
                label="Quotation date"
                title="Choose quotation date"
                value={quotationDate}
                onChange={(value) => {
                  setQuotationDate(value);
                  setIssues([]);
                }}
                clearable={false}
                disabled={!canEdit}
              />
            </View>
            <View style={styles.column}>
              <DateField
                variant="form"
                label="Expiry date"
                title="Choose expiry date"
                value={expiryDate}
                onChange={(value) => {
                  setExpiryDate(value);
                  setIssues([]);
                }}
                placeholder="Optional"
                minimumDate={quotationDate || undefined}
                disabled={!canEdit}
              />
            </View>
          </View>
          <FormField
            label="Reference number (optional)"
            value={referenceNumber}
            onChangeText={(value) => {
              setReferenceNumber(value);
              setIssues([]);
            }}
            editable={canEdit}
          />
          <FormField
            label="Subject (optional)"
            value={subject}
            onChangeText={(value) => {
              setSubject(value);
              setIssues([]);
            }}
            multiline
            numberOfLines={2}
            style={styles.subjectInput}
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
          const calculated = lineAmount(line);
          return (
            <View key={line.key} style={styles.lineCard}>
              <View style={styles.lineHeader}>
                <View style={styles.lineNumber}>
                  <Text style={styles.lineNumberText}>{index + 1}</Text>
                </View>
                <View style={styles.flex}>
                  <Text numberOfLines={1} style={styles.lineName}>
                    {line.name}
                  </Text>
                  <Text style={styles.lineMeta}>
                    {calculated === null
                      ? 'Check line values'
                      : money(
                          (record?.syncStatus === 'synced' ? line.serverTotal : undefined) ??
                            calculated,
                        )}
                  </Text>
                </View>
                {canEdit ? (
                  <Pressable
                    accessibilityLabel={`Remove ${line.name}`}
                    hitSlop={10}
                    onPress={() => {
                      setLines((current) => current.filter((_, position) => position !== index));
                      setIssues([]);
                    }}
                  >
                    <Trash2 size={19} color={colors.danger} />
                  </Pressable>
                ) : null}
              </View>
              <FormField
                label="Description"
                value={String(line.description ?? '')}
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
            <Text style={styles.addEmptyText}>Choose a saved product or service.</Text>
          </Pressable>
        ) : null}

        <Text style={styles.section}>VAT</Text>
        <View style={styles.vatCard}>
          <View style={styles.vatToggleRow}>
            <View style={styles.flex}>
              <Text style={styles.vatTitle}>Apply VAT at {VAT_RATE}%</Text>
              <Text style={styles.vatHelp}>Adds VAT to the quotation total.</Text>
            </View>
            <Switch
              disabled={!canEdit}
              value={vatEnabled}
              onValueChange={(enabled) => {
                setVatEnabled(enabled);
                setVatAppliesTo('items');
                setIssues([]);
              }}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.surface}
            />
          </View>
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
                setIssues([]);
              }}
              multiline
              editable={canEdit}
            />
            <FormField
              label="Notes (optional)"
              value={notes}
              onChangeText={(value) => {
                setNotes(value);
                setIssues([]);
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
            <Text style={styles.totalLabel}>VAT</Text>
            <Text style={styles.totalAmount}>{money(totals.vat)}</Text>
          </View>
          <View style={styles.grandTotal}>
            <Text style={styles.grandLabel}>Quotation total</Text>
            <Text style={styles.grandAmount}>{money(totals.total)}</Text>
          </View>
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
                variant="secondary"
                loading={saving}
                onPress={() => void submit(false)}
                style={styles.saveButton}
              />
              <Button
                label="Save draft & new"
                loading={saving}
                onPress={() => void submit(true)}
                style={styles.saveButton}
              />
            </View>
          </View>
        ) : null}

        {record ? (
          <View style={styles.pdfCard}>
            <View style={styles.pdfHeader}>
              <View style={styles.pdfIcon}>
                <FileText size={20} color={colors.primary} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.pdfTitle}>Quotation PDF</Text>
                <View style={styles.pdfStatus}>
                  {record.syncStatus === 'synced' && record.serverId ? (
                    <Cloud size={12} color={colors.secondary} />
                  ) : (
                    <FilePenLine size={12} color={colors.warningInk} />
                  )}
                  <Text style={styles.pdfStatusText}>
                    {record.syncStatus === 'synced' && record.serverId
                      ? 'Official copy'
                      : 'Provisional copy'}
                  </Text>
                </View>
              </View>
            </View>
            <View style={styles.pdfActions}>
              <Pressable
                accessibilityRole="button"
                disabled={Boolean(pdfAction)}
                onPress={() => void runQuotationPdfAction('download')}
                style={({ pressed }) => [
                  styles.pdfAction,
                  pressed && styles.pdfActionPressed,
                  pdfAction && styles.pdfActionDisabled,
                ]}
              >
                {pdfAction === 'download' ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <Download size={18} color={colors.primary} />
                )}
                <Text style={styles.pdfActionText}>Download PDF</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={Boolean(pdfAction)}
                onPress={() => void runQuotationPdfAction('share')}
                style={({ pressed }) => [
                  styles.pdfAction,
                  pressed && styles.pdfActionPressed,
                  pdfAction && styles.pdfActionDisabled,
                ]}
              >
                {pdfAction === 'share' ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <Share2 size={18} color={colors.primary} />
                )}
                <Text style={styles.pdfActionText}>Share PDF</Text>
              </Pressable>
            </View>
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
              <Text style={styles.modalSubtitle}>{selectorRows.length} saved</Text>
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

          {selector === 'party' && canQuickAddParty ? (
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
              const isProduct = selector === 'product';
              const title = isProduct
                ? recordName('products', item.data)
                : recordName(partyKind === 'vendor' ? 'vendors' : 'customers', item.data);
              const subtitle = isProduct
                ? `${String(item.data.sku ?? item.data.type ?? 'Item')} · ${money(
                    Number(item.data.sales_rate ?? item.data.selling_price ?? item.data.mrp ?? 0),
                  )}`
                : [item.data.email, item.data.phone, item.data.mobile]
                    .filter(Boolean)
                    .join(' · ') || 'Saved contact';
              return (
                <Pressable
                  onPress={() => {
                    if (isProduct) addProduct(item);
                    else {
                      setPartySyncUuid(item.syncUuid);
                      setSelector(null);
                      setSelectorSearch('');
                      setIssues([]);
                    }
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
    modeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 7,
      marginTop: 6,
    },
    modeChip: {
      minHeight: 30,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
    },
    modeText: { color: colors.inkMuted, fontSize: 9, fontWeight: '800' },
    modeOffline: { borderColor: colors.warningSoft, backgroundColor: colors.warningSoft },
    modeOfflineText: { color: colors.warningInk },
    notice: {
      minHeight: 38,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingHorizontal: 11,
      marginTop: 10,
      borderRadius: radius.pill,
      backgroundColor: colors.warningSoft,
    },
    noticeText: { color: colors.warningInk, fontSize: 10, fontWeight: '800' },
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
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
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
    sectionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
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
      minWidth: 142,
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
    partyKinds: { flexDirection: 'row', gap: 8, marginBottom: 9 },
    partyKind: {
      flex: 1,
      minHeight: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    partyKindSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    partyKindText: { color: colors.inkMuted, fontSize: 11, fontWeight: '800' },
    partyKindTextSelected: { color: colors.primary },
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
    subjectInput: { height: 72, minHeight: 72 },
    twoColumns: { flexDirection: 'row', gap: 10 },
    column: { flex: 1, minWidth: 0 },
    lineCard: {
      padding: 15,
      paddingBottom: 0,
      marginBottom: 11,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    lineHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginBottom: 14,
    },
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
    vatCard: { padding: 15, borderRadius: radius.lg, backgroundColor: colors.surface },
    vatToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    vatTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
    vatHelp: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 3 },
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
    totalsCard: {
      padding: 17,
      marginTop: 20,
      borderRadius: radius.lg,
      backgroundColor: colors.primarySoft,
    },
    totalRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 12,
      marginBottom: 10,
    },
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
    saveArea: { marginTop: 18 },
    saveRow: { flexDirection: 'row', gap: 10 },
    saveButton: { flex: 1 },
    pdfCard: {
      padding: 15,
      marginTop: 16,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    pdfHeader: { flexDirection: 'row', alignItems: 'center', gap: 11 },
    pdfIcon: {
      width: 42,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: colors.primarySoft,
    },
    pdfTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
    pdfStatus: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
    pdfStatusText: { color: colors.inkMuted, fontSize: 9, fontWeight: '700' },
    pdfActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
    pdfAction: {
      minHeight: 48,
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
    },
    pdfActionPressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
    pdfActionDisabled: { opacity: 0.55 },
    pdfActionText: { color: colors.primary, fontSize: 11, fontWeight: '900' },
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
  });
