import type { LocalRecord, LocalSyncStatus } from '@/database/repository';
import {
  calculateInvoiceTotals,
  parseFiniteDecimal,
  type InvoiceLedgerAdjustmentDraft,
  type InvoiceLineDraft,
  type InvoiceTaxRate,
  type InvoiceTotalsCalculation,
  type InvoiceVatAppliesTo,
} from '@/features/documents/invoice-draft';
import { toCalendarDate } from '@/utils/calendar-date';

type UnknownRecord = Record<string, unknown>;

export type InvoiceOfflineDraftAdjustment = InvoiceLedgerAdjustmentDraft & {
  accountName?: string;
  key?: string;
};

/**
 * The persisted invoice-composer shape used before a voucher is submitted.
 * The fields are optional so older locally saved drafts remain printable.
 */
export type InvoiceOfflineDraftPayload = UnknownRecord & {
  voucherTypeId?: string | number;
  invoiceDate?: string;
  dueDate?: string | null;
  partySyncUuid?: string;
  partyKind?: 'customer' | 'vendor';
  referenceNumber?: string | null;
  narration?: string | null;
  termsAndConditions?: string | null;
  notes?: string | null;
  provisionalNumber?: string;
  partyName?: string;
  partyEmail?: string;
  partyPhone?: string;
  partyAddress?: string;
  voucherTypeName?: string;
  status?: 'draft' | 'posted';
  lines?: readonly InvoiceLineDraft[];
  adjustments?: readonly InvoiceOfflineDraftAdjustment[];
  vatEnabled?: boolean;
  vatAppliesTo?: InvoiceVatAppliesTo;
  taxRate?: InvoiceTaxRate | null;
};

export type InvoiceOfflineRecord = Pick<
  LocalRecord,
  'syncUuid' | 'syncStatus' | 'data' | 'updatedAt'
>;

export type InvoiceOfflineDocumentSource =
  | { kind: 'record'; record: InvoiceOfflineRecord }
  | {
      kind: 'draft';
      draft: InvoiceOfflineDraftPayload;
      draftUuid?: string;
      updatedAt?: string | null;
    };

export type InvoiceOfflineDocumentOptions = {
  companyName: string;
  currencySymbol?: string;
  /** A previously cached image. Remote and SVG URLs are deliberately rejected. */
  companyLogoDataUri?: string | null;
};

export type InvoiceOfflinePrintLine = {
  name: string;
  description: string;
  quantity: number | null;
  rate: number | null;
  discount: number | null;
  vatRate: number | null;
  total: number | null;
};

export type InvoiceOfflinePrintAdjustment = {
  name: string;
  narration: string;
  amount: number | null;
};

export type InvoiceOfflineDocument = {
  sourceKind: InvoiceOfflineDocumentSource['kind'];
  syncStatus: LocalSyncStatus;
  isProvisional: boolean;
  number: string;
  invoiceTypeName: string;
  status: string;
  companyName: string;
  companyLogoDataUri: string | null;
  currencySymbol: string;
  partyName: string;
  partyEmail: string;
  partyPhone: string;
  partyAddress: string;
  partyLabel: 'Bill to' | 'Bill from';
  invoiceDate: string;
  dueDate: string;
  referenceNumber: string;
  narration: string;
  termsLabel: string;
  termsAndConditions: string;
  notesLabel: string;
  notes: string;
  lines: InvoiceOfflinePrintLine[];
  adjustments: InvoiceOfflinePrintAdjustment[];
  totals: InvoiceTotalsCalculation;
  authoritativeTotal: number | null;
  hasTotalMismatch: boolean;
  updatedAt: string;
};

const SAFE_INLINE_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/]+={0,2}$/i;
const AUTOMATIC_VAT_NARRATION = /^VAT(?:\s*@|\b)/i;

function asObject(value: unknown): UnknownRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null;
}

function text(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    const candidate = text(value);
    if (candidate) return candidate;
  }
  return '';
}

function values(value: unknown): UnknownRecord[] {
  return Array.isArray(value)
    ? value.map(asObject).filter((entry): entry is UnknownRecord => entry !== null)
    : [];
}

function decimal(value: unknown): number | null {
  return typeof value === 'string' || typeof value === 'number' ? parseFiniteDecimal(value) : null;
}

function firstDecimal(...candidates: unknown[]): number | null {
  for (const candidate of candidates) {
    const parsed = decimal(candidate);
    if (parsed !== null) return parsed;
  }
  return null;
}

function invoiceSnapshot(data: UnknownRecord): UnknownRecord | null {
  const snapshot = asObject(data.invoice_snapshot);
  if (!snapshot) return null;
  const version = firstText(snapshot.version, snapshot.schema_version, snapshot.schemaVersion)
    .toLowerCase()
    .replace(/^v/, '');
  return version === '1' ? snapshot : null;
}

function printableStatus(
  rawStatus: unknown,
  syncStatus: LocalSyncStatus,
  sourceKind: InvoiceOfflineDocumentSource['kind'],
): string {
  if (sourceKind === 'draft' || syncStatus === 'draft') return 'DRAFT';
  const status = firstText(rawStatus, 'draft').replaceAll('_', ' ').toUpperCase();
  if (syncStatus !== 'synced' && status === 'POSTED') return 'POSTING REQUESTED';
  return status;
}

function isVendorParty(...candidates: unknown[]): boolean {
  for (const candidate of candidates) {
    const value = text(candidate).toLowerCase();
    if (!value) continue;
    if (value === 'vendor' || value === 'supplier') return true;
    if (value === 'customer' || value === 'client') return false;
  }
  return false;
}

function voucherCodeIsPurchase(value: unknown): boolean {
  const code = text(value).toUpperCase();
  return /^(?:PUR|PR)(?:$|[-_/.])/.test(code);
}

function partyLabel(input: {
  snapshotParty?: UnknownRecord | null;
  snapshotVoucherType?: UnknownRecord | null;
  mobileParty?: UnknownRecord | null;
  data?: UnknownRecord;
  draft?: InvoiceOfflineDraftPayload;
}): 'Bill to' | 'Bill from' {
  const { snapshotParty, snapshotVoucherType, mobileParty, data, draft } = input;
  const explicitVendor = isVendorParty(
    snapshotParty?.type,
    snapshotParty?.kind,
    snapshotParty?.party_type,
    snapshotVoucherType?.party_kind,
    snapshotVoucherType?.party_type,
    mobileParty?.type,
    data?.party_type,
    draft?.partyKind,
  );
  const explicitCustomer = [
    snapshotParty?.type,
    snapshotParty?.kind,
    snapshotParty?.party_type,
    snapshotVoucherType?.party_kind,
    snapshotVoucherType?.party_type,
    mobileParty?.type,
    data?.party_type,
    draft?.partyKind,
  ].some((value) => ['customer', 'client'].includes(text(value).toLowerCase()));
  const hasVendorUuid = Boolean(firstText(snapshotParty?.vendor_sync_uuid, data?.vendor_sync_uuid));
  const purchaseType =
    voucherCodeIsPurchase(firstText(snapshotVoucherType?.code, data?.voucher_type_code)) ||
    /(?:purchase|vendor|supplier)/i.test(
      firstText(snapshotVoucherType?.name, data?.voucher_type_name, draft?.voucherTypeName),
    );

  return explicitVendor || (!explicitCustomer && (hasVendorUuid || purchaseType))
    ? 'Bill from'
    : 'Bill to';
}

function officialInvoiceNumber(input: {
  snapshot: UnknownRecord | null;
  voucherType: UnknownRecord | null;
  data: UnknownRecord;
  fallback: string;
}): string {
  const official = asObject(input.snapshot?.official_number);
  const display = firstText(official?.display);
  if (display) return display;

  const scalarOfficial = asObject(input.snapshot?.official_number)
    ? ''
    : firstText(input.snapshot?.official_number);
  const raw = firstText(
    official?.raw,
    official?.number,
    scalarOfficial,
    input.snapshot?.voucher_number,
    input.data.official_voucher_number,
    input.data.voucher_number,
  );
  if (!raw) return input.fallback;
  const prefix = firstText(
    official?.prefix,
    input.voucherType?.prefix,
    input.snapshot?.voucher_type_prefix,
    input.data.voucher_type_prefix,
  );
  return /^\d+$/.test(raw) ? `${prefix}${raw.padStart(4, '0')}` : raw;
}

function completeSnapshotTotals(
  snapshot: UnknownRecord,
  rawItems: readonly UnknownRecord[],
): InvoiceTotalsCalculation | null {
  const rawTotals = asObject(snapshot.totals);
  if (!rawTotals || !Array.isArray(snapshot.items) || rawItems.length !== snapshot.items.length)
    return null;

  const subtotal = decimal(rawTotals.gross_items);
  const discountTotal = decimal(rawTotals.discount);
  const netSubtotal = decimal(rawTotals.items_subtotal);
  const vatTotal = decimal(rawTotals.vat);
  const adjustmentsTotal = decimal(rawTotals.additional_ledger);
  const grandTotal = decimal(rawTotals.grand_total);
  if (
    subtotal === null ||
    discountTotal === null ||
    netSubtotal === null ||
    vatTotal === null ||
    adjustmentsTotal === null ||
    grandTotal === null
  )
    return null;

  const lines = rawItems.map((item) => {
    const quantity = decimal(item.quantity);
    const rate = decimal(item.rate);
    const discount = decimal(item.discount_amount ?? item.discount);
    const grossAmount = decimal(item.gross_amount);
    const taxableAmount = decimal(item.amount);
    const vatAmount = decimal(item.vat_amount);
    const totalAmount = decimal(item.total);
    if (
      quantity === null ||
      rate === null ||
      discount === null ||
      grossAmount === null ||
      taxableAmount === null ||
      vatAmount === null ||
      totalAmount === null
    )
      return null;
    return {
      valid: true,
      issues: [],
      quantity,
      rate,
      discount,
      vatRate: decimal(item.vat_rate),
      grossAmount,
      taxableAmount,
      vatAmount,
      totalAmount,
    };
  });
  if (lines.some((line) => line === null)) return null;

  return {
    valid: true,
    issues: [],
    lines: lines.filter((line): line is NonNullable<typeof line> => line !== null),
    subtotal,
    discountTotal,
    netSubtotal,
    vatTotal,
    vatBase: null,
    vatRate: null,
    vatTreatment: null,
    adjustmentsTotal,
    grandTotal,
  };
}

function normalizeLine(item: UnknownRecord, index: number): InvoiceLineDraft {
  return {
    productSyncUuid: firstText(
      item.productSyncUuid,
      item.product_sync_uuid,
      item.product_id,
      `print-line-${index + 1}`,
    ),
    name: firstText(item.name, item.product_name, item.description, `Item ${index + 1}`),
    description: firstText(item.description, item.product_name, item.name),
    quantity: (item.quantity ?? 0) as string | number,
    rate: (item.rate ?? item.unit_price ?? 0) as string | number,
    discount: (item.discount ?? item.discount_amount ?? 0) as string | number,
    vatRate: (item.vatRate ?? item.vat_rate ?? item.tax_percentage ?? 0) as string | number,
  };
}

function normalizeAdjustment(item: UnknownRecord, index: number): InvoiceOfflineDraftAdjustment {
  return {
    key: firstText(item.key, `print-adjustment-${index + 1}`),
    ledgerAccountId: (item.ledgerAccountId ?? item.ledger_account_id ?? '') as string | number,
    accountName: firstText(
      item.accountName,
      item.account_name,
      item.ledger_account_name,
      item.name,
      item.code,
      `Adjustment ${index + 1}`,
    ),
    amount: (item.amount ?? 0) as string | number,
    narration: firstText(item.narration),
  };
}

function printLines(
  lines: readonly InvoiceLineDraft[],
  totals: InvoiceTotalsCalculation,
): InvoiceOfflinePrintLine[] {
  return lines.map((line, index) => {
    const calculated = totals.lines[index];
    return {
      name: line.name.trim() || `Item ${index + 1}`,
      description: line.description.trim(),
      quantity: calculated?.quantity ?? null,
      rate: calculated?.rate ?? null,
      discount: calculated?.discount ?? null,
      vatRate: calculated?.vatRate ?? null,
      total: calculated?.totalAmount ?? null,
    };
  });
}

function printAdjustments(
  adjustments: readonly InvoiceOfflineDraftAdjustment[],
): InvoiceOfflinePrintAdjustment[] {
  return adjustments.map((adjustment, index) => {
    const amount =
      typeof adjustment.amount === 'number'
        ? adjustment.amount
        : Number(String(adjustment.amount).trim());
    return {
      name: adjustment.accountName?.trim() || `Adjustment ${index + 1}`,
      narration: adjustment.narration?.trim() ?? '',
      amount: Number.isFinite(amount) ? amount : null,
    };
  });
}

function invoiceMetadata(data: UnknownRecord): UnknownRecord {
  return asObject(data.meta_data) ?? {};
}

function customFields(metadata: UnknownRecord): UnknownRecord {
  return asObject(metadata.invoice_custom_fields) ?? {};
}

function mobileParty(metadata: UnknownRecord): UnknownRecord {
  return asObject(metadata.mobile_party) ?? {};
}

function normalizedRecordSource(record: InvoiceOfflineRecord) {
  const data = record.data;
  const metadata = invoiceMetadata(data);
  const custom = customFields(metadata);
  const legacyParty = mobileParty(metadata);
  const taxSnapshot = asObject(metadata.tax);
  const snapshot = invoiceSnapshot({
    ...data,
    invoice_snapshot: data.source_invoice_snapshot ?? data.invoice_snapshot,
  });
  const snapshotParty = asObject(snapshot?.party);
  const snapshotVoucherType = asObject(snapshot?.voucher_type);
  const snapshotHasItems = Boolean(snapshot && Array.isArray(snapshot.items));
  const snapshotHasAdjustments = Boolean(
    snapshot && Array.isArray(snapshot.additional_ledger_adjustments),
  );
  const legacyLines = values(data.items).length
    ? values(data.items)
    : values(metadata.inventory_items);
  const legacyAdjustments = values(data.additional_ledger_accounts).length
    ? values(data.additional_ledger_accounts)
    : values(metadata.additional_ledger_accounts);
  const rawLines = snapshotHasItems ? values(snapshot?.items) : legacyLines;
  const rawAdjustments = snapshotHasAdjustments
    ? values(snapshot?.additional_ledger_adjustments)
    : legacyAdjustments;
  const adjustments = rawAdjustments
    .map(normalizeAdjustment)
    .filter((adjustment) => !AUTOMATIC_VAT_NARRATION.test(adjustment.narration ?? ''));

  const provisionalNumber = firstText(
    data.client_voucher_number,
    metadata.client_voucher_number,
    `MOBILE-${record.syncUuid.slice(0, 8).toUpperCase()}`,
  );
  const officialNumber = officialInvoiceNumber({
    snapshot,
    voucherType: snapshotVoucherType,
    data,
    fallback: provisionalNumber,
  });
  const snapshotTotals = snapshot ? completeSnapshotTotals(snapshot, rawLines) : null;
  const authoritativeTotal = firstDecimal(
    asObject(snapshot?.totals)?.grand_total,
    data.transaction_total_amount,
    data.total_amount,
  );
  const authoritativeParty = snapshot !== null;
  const taxRate =
    taxSnapshot || data.tax_rate_id != null
      ? ({
          id: (taxSnapshot?.tax_rate_id ?? data.tax_rate_id ?? 0) as string | number,
          code: firstText(taxSnapshot?.code),
          name: firstText(taxSnapshot?.name, data.tax_rate_name),
          rate: (taxSnapshot?.rate ?? data.tax_rate ?? 0) as string | number,
          treatment: firstText(taxSnapshot?.treatment, data.tax_treatment, 'standard'),
        } satisfies InvoiceTaxRate)
      : null;

  return {
    syncStatus: record.syncStatus,
    isProvisional: record.syncStatus !== 'synced',
    number: record.syncStatus === 'synced' ? officialNumber : provisionalNumber,
    invoiceTypeName: firstText(
      snapshotVoucherType?.name,
      snapshotVoucherType?.code,
      data.voucher_type_name,
      data.voucher_type_code,
      'Invoice',
    ),
    status: printableStatus(data.status, record.syncStatus, 'record'),
    partyName: authoritativeParty
      ? firstText(
          snapshotParty?.display_name,
          snapshotParty?.name,
          snapshotParty?.company_name,
          'Party not selected',
        )
      : firstText(
          data.party_name,
          legacyParty.display_name,
          legacyParty.name,
          'Party not selected',
        ),
    partyEmail: authoritativeParty
      ? firstText(snapshotParty?.email)
      : firstText(data.party_email, data.email, legacyParty.email),
    partyPhone: authoritativeParty
      ? firstText(snapshotParty?.phone)
      : firstText(data.party_phone, data.phone, legacyParty.phone),
    partyAddress: authoritativeParty
      ? firstText(snapshotParty?.address)
      : firstText(data.party_address, data.address, legacyParty.address),
    partyLabel: partyLabel({
      snapshotParty,
      snapshotVoucherType,
      mobileParty: authoritativeParty ? null : legacyParty,
      data: authoritativeParty ? undefined : data,
    }),
    invoiceDate: toCalendarDate(firstText(data.voucher_date)),
    dueDate: toCalendarDate(firstText(data.due_date)),
    referenceNumber: firstText(data.reference_number),
    narration: firstText(data.narration),
    termsLabel: authoritativeParty
      ? firstText(snapshot?.terms_label, 'Terms & Conditions')
      : firstText(data.terms_label, custom.terms_label, 'Terms & Conditions'),
    termsAndConditions: authoritativeParty
      ? firstText(snapshot?.terms_and_conditions)
      : firstText(data.terms_and_conditions, custom.terms_and_conditions),
    notesLabel: authoritativeParty
      ? firstText(snapshot?.notes_label, 'Notes')
      : firstText(data.notes_label, custom.notes_label, 'Notes'),
    notes: authoritativeParty ? firstText(snapshot?.notes) : firstText(data.notes, custom.notes),
    lines: rawLines.map(normalizeLine),
    adjustments,
    vatEnabled: Boolean(data.vat_enabled ?? taxSnapshot),
    vatAppliesTo:
      (data.vat_applies_to ?? taxSnapshot?.vat_applies_to) === 'items_and_charges'
        ? ('items_and_charges' as const)
        : ('items_only' as const),
    taxRate,
    snapshotTotals,
    authoritativeTotal,
    updatedAt: firstText(record.updatedAt, data.updated_at),
  };
}

function normalizedDraftSource(draft: InvoiceOfflineDraftPayload, updatedAt?: string | null) {
  const rawLines = Array.isArray(draft.lines) ? draft.lines : [];
  const rawAdjustments = Array.isArray(draft.adjustments) ? draft.adjustments : [];
  const lines = rawLines.map((line, index) => normalizeLine(asObject(line) ?? {}, index));
  const adjustments = rawAdjustments
    .map((adjustment, index) => normalizeAdjustment(asObject(adjustment) ?? {}, index))
    .filter((adjustment) => !AUTOMATIC_VAT_NARRATION.test(adjustment.narration ?? ''));

  return {
    syncStatus: 'draft' as const,
    isProvisional: true,
    number: firstText(draft.provisionalNumber, 'MOBILE-DRAFT'),
    invoiceTypeName: firstText(draft.voucherTypeName, 'Invoice'),
    status: printableStatus(draft.status, 'draft', 'draft'),
    partyName: firstText(draft.partyName, 'Party not selected'),
    partyEmail: firstText(draft.partyEmail),
    partyPhone: firstText(draft.partyPhone),
    partyAddress: firstText(draft.partyAddress),
    partyLabel: partyLabel({ draft }),
    invoiceDate: firstText(draft.invoiceDate).slice(0, 10),
    dueDate: firstText(draft.dueDate).slice(0, 10),
    referenceNumber: firstText(draft.referenceNumber),
    narration: firstText(draft.narration),
    termsLabel: 'Terms & Conditions',
    termsAndConditions: firstText(draft.termsAndConditions),
    notesLabel: 'Notes',
    notes: firstText(draft.notes),
    lines,
    adjustments,
    vatEnabled: draft.vatEnabled === true,
    vatAppliesTo:
      draft.vatAppliesTo === 'items_and_charges'
        ? ('items_and_charges' as const)
        : ('items_only' as const),
    taxRate: draft.taxRate ?? null,
    snapshotTotals: null,
    authoritativeTotal: null,
    updatedAt: firstText(updatedAt),
  };
}

export function isSafeInvoiceLogoDataUri(value: unknown): value is string {
  return typeof value === 'string' && SAFE_INLINE_IMAGE.test(value);
}

/** Converts a saved voucher or unfinished composer draft into one print-safe model. */
export function buildOfflineInvoiceDocument(
  source: InvoiceOfflineDocumentSource,
  options: InvoiceOfflineDocumentOptions,
): InvoiceOfflineDocument {
  const normalized =
    source.kind === 'record'
      ? normalizedRecordSource(source.record)
      : normalizedDraftSource(source.draft, source.updatedAt);
  const sourceData =
    source.kind === 'record' ? source.record.data : (source.draft as Record<string, unknown>);
  const currencySnapshot = asObject(sourceData.currency_snapshot);
  const savedCode = firstText(
    sourceData.transaction_currency_code,
    sourceData.transactionCurrencyCode,
    currencySnapshot?.transaction_currency_code,
  );
  const recomputedTotals = calculateInvoiceTotals(normalized.lines, normalized.adjustments, {
    currencyCode: savedCode || undefined,
    enabled: normalized.vatEnabled,
    appliesTo: normalized.vatAppliesTo,
    taxRate: normalized.taxRate,
  });
  const selectedSnapshotTotals =
    source.kind === 'record' &&
    normalized.syncStatus === 'synced' &&
    normalized.snapshotTotals !== null
      ? normalized.snapshotTotals
      : null;
  const usesSnapshotTotals = selectedSnapshotTotals !== null;
  const totals = selectedSnapshotTotals ?? recomputedTotals;
  const hasTotalMismatch =
    !usesSnapshotTotals &&
    normalized.authoritativeTotal !== null &&
    recomputedTotals.grandTotal !== null &&
    Math.abs(normalized.authoritativeTotal - recomputedTotals.grandTotal) > 0.02;

  return {
    sourceKind: source.kind,
    syncStatus: normalized.syncStatus,
    isProvisional: normalized.isProvisional,
    number: normalized.number,
    invoiceTypeName: normalized.invoiceTypeName,
    status: normalized.status,
    companyName: options.companyName.trim() || 'Your business',
    companyLogoDataUri: isSafeInvoiceLogoDataUri(options.companyLogoDataUri)
      ? options.companyLogoDataUri
      : null,
    currencySymbol: savedCode ? savedCode + ' ' : options.currencySymbol?.trim() || '₦',
    partyName: normalized.partyName,
    partyEmail: normalized.partyEmail,
    partyPhone: normalized.partyPhone,
    partyAddress: normalized.partyAddress,
    partyLabel: normalized.partyLabel,
    invoiceDate: normalized.invoiceDate,
    dueDate: normalized.dueDate,
    referenceNumber: normalized.referenceNumber,
    narration: normalized.narration,
    termsLabel: normalized.termsLabel,
    termsAndConditions: normalized.termsAndConditions,
    notesLabel: normalized.notesLabel,
    notes: normalized.notes,
    lines: printLines(normalized.lines, totals),
    adjustments: printAdjustments(normalized.adjustments),
    totals,
    authoritativeTotal: normalized.authoritativeTotal,
    hasTotalMismatch,
    updatedAt: normalized.updatedAt,
  };
}

export function escapeInvoiceHtml(value: unknown): string {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character]!,
  );
}

function formatDecimal(value: number | null, maximumFractionDigits = 2): string {
  if (value === null || !Number.isFinite(value)) return '-';
  return value.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits,
  });
}

function money(document: InvoiceOfflineDocument, value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '-';
  return `${escapeInvoiceHtml(document.currencySymbol)}${Number(value ?? 0).toLocaleString('en', { minimumFractionDigits: document.currencySymbol.trim() === 'JPY' ? 0 : 2, maximumFractionDigits: document.currencySymbol.trim() === 'JPY' ? 0 : 2 })}`;
}

function metaItem(label: string, value: string): string {
  if (!value) return '';
  return `<div class="meta-item"><span>${label}</span><strong>${escapeInvoiceHtml(value)}</strong></div>`;
}

function optionalCopy(title: string, value: string): string {
  if (!value) return '';
  return `<section class="copy-block"><h3>${escapeInvoiceHtml(title)}</h3><p>${escapeInvoiceHtml(value)}</p></section>`;
}

function copyMarking(document: InvoiceOfflineDocument): {
  heading: string;
  subheading: string;
  explanation: string;
  footer: string;
} {
  if (document.sourceKind === 'draft' || document.syncStatus === 'draft') {
    return {
      heading: 'UNFINISHED DRAFT',
      subheading: 'NOT SUBMITTED',
      explanation:
        'This draft exists only on this device and has not been submitted for synchronization.',
      footer: 'UNFINISHED DRAFT · NOT SUBMITTED',
    };
  }
  if (document.syncStatus === 'pending') {
    return {
      heading: 'PROVISIONAL',
      subheading: 'PENDING SYNC',
      explanation: 'This invoice number and posting status are subject to server validation.',
      footer: 'PROVISIONAL · PENDING SYNC',
    };
  }
  if (document.syncStatus === 'failed' || document.syncStatus === 'conflict') {
    return {
      heading: 'PROVISIONAL',
      subheading: 'SYNC NEEDS ATTENTION',
      explanation: 'This invoice is stored on this device, but synchronization must be reviewed.',
      footer: 'PROVISIONAL · SYNC NEEDS ATTENTION',
    };
  }
  return {
    heading: '',
    subheading: '',
    explanation: '',
    footer: 'LOCAL COPY',
  };
}

/** Builds a self-contained A4 document suitable for Expo Print while offline. */
export function renderOfflineInvoiceHtml(document: InvoiceOfflineDocument): string {
  const marking = copyMarking(document);
  const logo = document.companyLogoDataUri
    ? `<img class="company-logo" src="${escapeInvoiceHtml(document.companyLogoDataUri)}" alt="" />`
    : '';
  const copyNotice = marking.heading
    ? `<section class="copy-notice" aria-label="${escapeInvoiceHtml(marking.subheading)}">
        <strong>${escapeInvoiceHtml(marking.heading)}</strong>
        <span>${escapeInvoiceHtml(marking.subheading)}</span>
        <p>${escapeInvoiceHtml(marking.explanation)}</p>
      </section>`
    : '';
  const localCopyLabel =
    document.syncStatus === 'synced' ? '<div class="local-copy-label">LOCAL COPY</div>' : '';
  const partyContact = [document.partyEmail, document.partyPhone, document.partyAddress]
    .filter(Boolean)
    .map((value) => `<p class="party-contact">${escapeInvoiceHtml(value)}</p>`)
    .join('');
  const lineRows = document.lines
    .map(
      (line, index) => `
      <tr>
        <td class="line-number">${index + 1}</td>
        <td><strong>${escapeInvoiceHtml(line.name)}</strong>${line.description && line.description !== line.name ? `<small>${escapeInvoiceHtml(line.description)}</small>` : ''}</td>
        <td class="numeric">${formatDecimal(line.quantity, 4)}</td>
        <td class="numeric">${money(document, line.rate)}</td>
        <td class="numeric total-cell">${money(document, line.total)}</td>
      </tr>`,
    )
    .join('');
  const adjustmentRows = document.adjustments
    .map(
      (adjustment) => `
      <tr>
        <td>${escapeInvoiceHtml(adjustment.name)}${adjustment.narration ? `<small>${escapeInvoiceHtml(adjustment.narration)}</small>` : ''}</td>
        <td class="numeric">${money(document, adjustment.amount)}</td>
      </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeInvoiceHtml(document.invoiceTypeName)} ${escapeInvoiceHtml(document.number)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; color: #172033; background: #fff; font-family: Arial, Helvetica, sans-serif; font-size: 11px; }
    body { width: 100%; }
    .sheet { display: block; width: 100%; }
    .header { display: flex; justify-content: space-between; gap: 24px; padding-bottom: 18px; border-bottom: 2px solid #6d35ed; }
    .company { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .company-logo { width: 56px; height: 56px; border-radius: 12px; object-fit: contain; }
    .company h1 { margin: 0; font-size: 21px; line-height: 1.2; overflow-wrap: anywhere; }
    .company p, .document-heading p { margin: 5px 0 0; color: #697386; }
    .document-heading { text-align: right; }
    .document-heading h2 { margin: 0; color: #6d35ed; font-size: 25px; text-transform: uppercase; }
    .document-number { margin-top: 6px; font-size: 13px; font-weight: 700; overflow-wrap: anywhere; }
    .local-copy-label { display: inline-block; margin-top: 7px; padding: 4px 8px; border: 1px solid #9ca3af; border-radius: 999px; color: #596273; font-size: 8px; font-weight: 800; letter-spacing: 1px; }
    .copy-notice { margin: 16px 0 0; padding: 11px 14px; border: 2px solid #d97706; background: #fff7ed; text-align: center; }
    .copy-notice strong { color: #9a3412; font-size: 16px; letter-spacing: 1.5px; }
    .copy-notice span { display: block; margin-top: 3px; color: #9a3412; font-weight: 800; letter-spacing: 1px; }
    .copy-notice p { margin: 5px 0 0; color: #7c2d12; }
    .details-table { width: 100%; margin: 22px 0; border-collapse: separate; border-spacing: 8px 0; table-layout: fixed; break-inside: avoid; page-break-inside: avoid; }
    .details-table .details-cell { width: 50%; padding: 14px; border: 1px solid #dbe1ea; border-radius: 10px; vertical-align: top; }
    .details-table .details-party { background: #fff; }
    .details-table .details-meta { background: #fafbfe; }
    .details-cell h3, .copy-block h3 { margin: 0 0 10px; color: #6d35ed; font-size: 10px; letter-spacing: 1px; text-transform: uppercase; }
    .party-name { margin: 0; font-size: 16px; font-weight: 800; overflow-wrap: anywhere; }
    .party-contact { margin: 5px 0 0; color: #697386; line-height: 1.4; white-space: pre-wrap; overflow-wrap: anywhere; }
    .meta-list { display: block; }
    .meta-item { display: block; margin: 0 0 8px; }
    .meta-item:last-child { margin-bottom: 0; }
    .meta-item span { display: block; color: #7b8495; font-size: 9px; text-transform: uppercase; }
    .meta-item strong { display: block; margin-top: 3px; overflow-wrap: anywhere; }
    table { width: 100%; border-collapse: collapse; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    .line-head td { padding: 9px 7px; border: 0; color: #fff; background: #6d35ed; font-size: 9px; font-weight: 700; text-align: left; text-transform: uppercase; }
    .lines td, .adjustments-table td { padding: 10px 7px; border-bottom: 1px solid #e4e8ef; vertical-align: top; }
    .lines td small, .adjustments-table td small { display: block; margin-top: 4px; color: #7b8495; line-height: 1.35; white-space: pre-wrap; overflow-wrap: anywhere; }
    .line-number { width: 28px; color: #7b8495; }
    .numeric { text-align: right; white-space: nowrap; }
    .total-cell { font-weight: 800; }
    .empty-lines { padding: 24px; border: 1px solid #e4e8ef; color: #7b8495; text-align: center; }
    .summary-wrap { display: block; margin-top: 18px; break-inside: avoid; page-break-inside: avoid; }
    .summary-table { width: 310px; margin-left: auto; border-collapse: collapse; table-layout: fixed; }
    .summary-table td { padding: 6px 0; border: 0; vertical-align: top; }
    .summary-table .summary-label { width: 58%; padding-right: 20px; color: #697386; }
    .summary-table .summary-value { width: 42%; text-align: right; white-space: nowrap; font-weight: 700; }
    .summary-table .summary-total td { padding-top: 11px; border-top: 2px solid #6d35ed; color: #6d35ed; font-size: 16px; font-weight: 900; }
    .adjustments { margin-top: 18px; break-inside: avoid; page-break-inside: avoid; }
    .adjustments-table { break-inside: avoid; page-break-inside: avoid; }
    .adjustment-title td { padding: 0 0 7px; border: 0; font-size: 11px; font-weight: 700; }
    .copy-sections { display: block; margin-top: 22px; }
    .copy-block { display: block; margin-top: 10px; padding: 13px; border: 1px solid #e4e8ef; border-radius: 8px; break-inside: avoid; page-break-inside: avoid; }
    .copy-block:first-child { margin-top: 0; }
    .copy-block p { margin: 0; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
    .footer { margin-top: 20px; padding-top: 12px; color: #7b8495; font-size: 9px; text-align: center; }
  </style>
</head>
<body data-invoice-copy="${document.isProvisional ? 'provisional' : 'local'}">
  <main class="sheet">
    <header class="header">
      <div class="company">${logo}<div><h1>${escapeInvoiceHtml(document.companyName)}</h1><p>Generated from Ballie Mobile</p></div></div>
      <div class="document-heading"><h2>${escapeInvoiceHtml(document.invoiceTypeName)}</h2><div class="document-number">${escapeInvoiceHtml(document.number)}</div><p>${escapeInvoiceHtml(document.status.toUpperCase())}</p>${localCopyLabel}</div>
    </header>
    ${copyNotice}
    <table class="details-table" role="presentation"><tbody><tr>
      <td class="details-cell details-party"><h3>${escapeInvoiceHtml(document.partyLabel)}</h3><p class="party-name">${escapeInvoiceHtml(document.partyName)}</p>${partyContact}</td>
      <td class="details-cell details-meta"><h3>Invoice details</h3><div class="meta-list">
          ${metaItem('Invoice date', document.invoiceDate)}
          ${metaItem('Due date', document.dueDate)}
          ${metaItem('Reference', document.referenceNumber)}
          ${metaItem('Sync status', document.syncStatus)}
      </div></td>
    </tr></tbody></table>
    ${document.lines.length ? `<table class="lines"><tbody><tr class="line-head"><td>#</td><td>Item</td><td class="numeric">Qty</td><td class="numeric">Rate</td><td class="numeric">Amount</td></tr>${lineRows}</tbody></table>` : '<div class="empty-lines">No invoice lines are stored on this device.</div>'}
    ${document.adjustments.length ? `<section class="adjustments"><table class="adjustments-table"><tbody><tr class="adjustment-title"><td colspan="2">Additional charges / discounts</td></tr>${adjustmentRows}</tbody></table></section>` : ''}
    <div class="summary-wrap"><table class="summary-table" role="presentation"><tbody>
      <tr><td class="summary-label">Items total</td><td class="summary-value">${money(document, document.totals.subtotal)}</td></tr>
      <tr><td class="summary-label">Charges / discounts</td><td class="summary-value">${money(document, document.totals.adjustmentsTotal)}</td></tr>
      <tr><td class="summary-label">VAT</td><td class="summary-value">${money(document, document.totals.vatTotal)}</td></tr>
      <tr class="summary-total"><td class="summary-label">Invoice total</td><td class="summary-value">${money(document, document.totals.grandTotal)}</td></tr>
    </tbody></table></div>
    <div class="copy-sections">
      ${optionalCopy('Narration', document.narration)}
      ${optionalCopy(document.termsLabel, document.termsAndConditions)}
      ${optionalCopy(document.notesLabel, document.notes)}
    </div>
    <footer class="footer">${escapeInvoiceHtml(marking.footer)}</footer>
  </main>
</body>
</html>`;
}

/** Returns an ASCII-only filename suitable for Android sharing and storage. */
export function safeInvoicePdfFilename(document: InvoiceOfflineDocument): string {
  const number =
    document.number
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 72) || 'document';
  return `ballie-invoice-${number}${document.isProvisional ? '-provisional' : ''}.pdf`;
}
