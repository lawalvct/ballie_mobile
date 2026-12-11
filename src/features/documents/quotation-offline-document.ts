import { roundCurrency } from './document-currency';
import type { LocalRecord } from '@/database/repository';
import { parseFiniteDecimal, roundToTwoDecimals } from '@/features/documents/invoice-draft';
import { sanitizeInvoicePdfFileName } from '@/features/documents/offline-invoice-pdf';
import { recordName } from '@/features/records/record-config';
import { toCalendarDate } from '@/utils/calendar-date';

const VAT_RATE = 7.5;

export type QuotationOfflineDocumentLine = {
  name: string;
  description: string;
  quantity: number | null;
  rate: number | null;
  total: number | null;
};

export type QuotationOfflineDocument = {
  companyName: string;
  companyLogoDataUri: string | null;
  currencySymbol: string;
  documentTitle: string;
  number: string;
  syncStatus: LocalRecord['syncStatus'];
  quotationDate: string;
  expiryDate: string;
  referenceNumber: string;
  subject: string;
  partyLabel: string;
  partyName: string;
  partyEmail: string;
  partyPhone: string;
  partyAddress: string;
  lines: QuotationOfflineDocumentLine[];
  subtotal: number | null;
  vatAmount: number | null;
  total: number | null;
  vatEnabled: boolean;
  termsAndConditions: string;
  notes: string;
  valid: boolean;
  hasTotalMismatch: boolean;
};

export type BuildOfflineQuotationDocumentInput = {
  record: LocalRecord;
  quotationItems?: readonly LocalRecord[];
  customers?: readonly LocalRecord[];
  vendors?: readonly LocalRecord[];
  products?: readonly LocalRecord[];
  companyName: string;
  companyLogoDataUri?: string | null;
  currencySymbol: string;
};

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function finite(value: unknown): number | null {
  const parsed = parseFiniteDecimal(typeof value === 'number' ? value : String(value ?? ''));
  return parsed === null || !Number.isFinite(parsed) ? null : roundToTwoDecimals(parsed);
}

function identityMatch(record: LocalRecord, reference: unknown): boolean {
  const expected = String(reference ?? '').trim();
  return Boolean(
    expected &&
    (record.syncUuid === expected ||
      record.serverId === expected ||
      String(record.data.id ?? '') === expected),
  );
}

function findReference(records: readonly LocalRecord[], reference: unknown): LocalRecord | null {
  return records.find((record) => identityMatch(record, reference)) ?? null;
}

function address(data: Record<string, unknown>): string {
  const direct = String(data.full_address ?? data.address ?? '').trim();
  if (direct) return direct;
  return [
    data.address_line1,
    data.address_line2,
    data.city,
    data.state,
    data.postal_code,
    data.country_name ?? data.country,
  ]
    .filter(Boolean)
    .join(', ');
}

function displayQuotationNumber(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  return /^\d+$/.test(text) ? `QT-${text.padStart(4, '0')}` : text;
}

function recordItems(
  record: LocalRecord,
  quotationItems: readonly LocalRecord[],
): Record<string, unknown>[] {
  if (Array.isArray(record.data.items)) {
    return record.data.items.map((value) => asObject(value) ?? {});
  }

  const references = new Set(
    [record.syncUuid, record.serverId, record.data.id]
      .map((value) => String(value ?? '').trim())
      .filter(Boolean),
  );
  return quotationItems
    .filter((item) =>
      references.has(String(item.data.quotation_sync_uuid ?? item.data.quotation_id ?? '')),
    )
    .sort((left, right) => Number(left.data.sort_order ?? 0) - Number(right.data.sort_order ?? 0))
    .map((item) => item.data);
}

function safeLogoDataUri(value: string | null | undefined): string | null {
  const normalized = value?.trim() ?? '';
  return /^data:image\/(?:png|jpe?g|webp);base64,[a-z0-9+/=\s]+$/i.test(normalized)
    ? normalized
    : null;
}

export function buildOfflineQuotationDocument(
  input: BuildOfflineQuotationDocumentInput,
): QuotationOfflineDocument {
  const original = input.record;
  const snapshot = asObject(original.data.currency_snapshot);
  const savedCode = String(
    original.data.transaction_currency_code ?? snapshot?.transaction_currency_code ?? '',
  );
  const record = snapshot ? { ...original, data: { ...original.data, ...snapshot } } : original;
  const customers = input.customers ?? [];
  const vendors = input.vendors ?? [];
  const products = input.products ?? [];
  const customer = findReference(
    customers,
    record.data.customer_sync_uuid ?? record.data.customer_id,
  );
  const vendor = findReference(vendors, record.data.vendor_sync_uuid ?? record.data.vendor_id);
  const partyType = String(record.data.party_type ?? '').toLocaleLowerCase();
  const party =
    partyType === 'vendor' ? vendor : partyType === 'customer' ? customer : (customer ?? vendor);
  const partyKind = party === vendor && vendor ? 'vendors' : 'customers';
  const rawLines = recordItems(record, input.quotationItems ?? []);
  const lines = rawLines.map((item): QuotationOfflineDocumentLine => {
    const product = findReference(products, item.product_sync_uuid ?? item.product_id);
    const name = String(
      item.name ??
        item.product_name ??
        (product
          ? recordName('products', product.data)
          : (item.description ?? 'Product or service')),
    ).trim();
    const quantity = finite(item.quantity);
    const rate = savedCode ? parseFiniteDecimal(String(item.rate ?? '')) : finite(item.rate);
    const total =
      quantity !== null && quantity > 0 && rate !== null && rate >= 0
        ? roundCurrency(quantity * rate, savedCode)
        : null;
    return {
      name: name || 'Product or service',
      description: String(item.description ?? '').trim(),
      quantity,
      rate,
      total,
    };
  });

  const validLines =
    lines.length > 0 &&
    lines.every(
      (line) =>
        line.quantity !== null &&
        line.quantity > 0 &&
        line.rate !== null &&
        line.rate >= 0 &&
        line.total !== null,
    );
  const calculatedSubtotal = validLines
    ? roundToTwoDecimals(lines.reduce((sum, line) => sum + (line.total ?? 0), 0))
    : null;
  const storedVat = finite(record.data.tax_amount ?? record.data.vat_amount);
  const vatEnabled = record.data.vat_enabled === true || (storedVat ?? 0) > 0;
  const calculatedVat =
    calculatedSubtotal === null
      ? null
      : vatEnabled
        ? roundToTwoDecimals((calculatedSubtotal * VAT_RATE) / 100)
        : 0;
  const calculatedTotal =
    calculatedSubtotal === null || calculatedVat === null
      ? null
      : roundToTwoDecimals(calculatedSubtotal + calculatedVat);
  const storedSubtotal = finite(record.data.subtotal);
  const storedTotal = finite(record.data.total_amount);
  const hasTotalMismatch = Boolean(
    storedTotal !== null &&
    calculatedTotal !== null &&
    Math.abs(storedTotal - calculatedTotal) > 0.02,
  );
  const number = displayQuotationNumber(
    record.data.display_number ??
      record.data.quotation_number ??
      record.data.official_quotation_number ??
      record.data.client_quotation_number,
  );

  return {
    companyName: input.companyName.trim() || 'Your business',
    companyLogoDataUri: safeLogoDataUri(input.companyLogoDataUri),
    currencySymbol: (savedCode ? savedCode + ' ' : input.currencySymbol.trim()) || '\u20A6',
    documentTitle: String(record.data.document_title ?? 'Quotation').trim() || 'Quotation',
    number: number || `MOBILE-${record.syncUuid.slice(0, 8).toUpperCase()}`,
    syncStatus: record.syncStatus,
    quotationDate: toCalendarDate(record.data.quotation_date),
    expiryDate: toCalendarDate(record.data.expiry_date),
    referenceNumber: String(record.data.reference_number ?? '').trim(),
    subject: String(record.data.subject ?? '').trim(),
    partyLabel: vendor && party === vendor ? 'Prepared for vendor' : 'Prepared for customer',
    partyName:
      String(
        record.data.party_name ??
          record.data.customer_name ??
          record.data.vendor_name ??
          (party ? recordName(partyKind, party.data) : ''),
      ).trim() || 'Party not available',
    partyEmail: String(record.data.party_email ?? party?.data.email ?? '').trim(),
    partyPhone: String(
      record.data.party_phone ?? party?.data.phone ?? party?.data.mobile ?? '',
    ).trim(),
    partyAddress: String(record.data.party_address ?? (party ? address(party.data) : '')).trim(),
    lines,
    subtotal: storedSubtotal ?? calculatedSubtotal,
    vatAmount: storedVat ?? calculatedVat,
    total: storedTotal ?? calculatedTotal,
    vatEnabled,
    termsAndConditions: String(record.data.terms_and_conditions ?? '').trim(),
    notes: String(record.data.notes ?? '').trim(),
    valid: validLines && !hasTotalMismatch,
    hasTotalMismatch,
  };
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function money(document: QuotationOfflineDocument, value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '-';
  return `${escapeHtml(document.currencySymbol)}${value.toLocaleString('en-NG', {
    minimumFractionDigits: document.currencySymbol.startsWith('JPY') ? 0 : 2,
    maximumFractionDigits: document.currencySymbol.startsWith('JPY') ? 0 : 2,
  })}`;
}

function copyBlock(title: string, value: string): string {
  if (!value) return '';
  return `<section class="copy"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(value)}</p></section>`;
}

export function renderOfflineQuotationHtml(document: QuotationOfflineDocument): string {
  if (!document.valid) {
    throw new Error(
      document.hasTotalMismatch
        ? 'The cached quotation total does not match its items. Sync before exporting it.'
        : 'Complete the quotation items before exporting a PDF.',
    );
  }

  const provisional = document.syncStatus === 'synced' ? '' : 'PROVISIONAL DRAFT';
  const logo = document.companyLogoDataUri
    ? `<img class="logo" src="${escapeHtml(document.companyLogoDataUri)}" alt="" />`
    : `<div class="logo fallback">${escapeHtml(document.companyName.charAt(0).toUpperCase() || 'B')}</div>`;
  const rows = document.lines
    .map(
      (line, index) => `<tr>
        <td><strong>${index + 1}. ${escapeHtml(line.name)}</strong>${
          line.description && line.description !== line.name
            ? `<small>${escapeHtml(line.description)}</small>`
            : ''
        }</td>
        <td class="number">${line.quantity?.toLocaleString('en-NG', { maximumFractionDigits: 4 })}</td>
        <td class="number">${money(document, line.rate)}</td>
        <td class="number"><strong>${money(document, line.total)}</strong></td>
      </tr>`,
    )
    .join('');

  return `<!doctype html><html><head><meta charset="utf-8" /><style>
    @page { size: A4; margin: 22mm 17mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #172033; font-family: Arial, Helvetica, sans-serif; font-size: 11px; }
    header { display: flex; justify-content: space-between; gap: 20px; padding-bottom: 18px; border-bottom: 3px solid #6d3bf5; }
    .brand { display: flex; align-items: center; gap: 11px; }
    .logo { width: 48px; height: 48px; object-fit: contain; border-radius: 10px; }
    .fallback { display: flex; align-items: center; justify-content: center; color: #6d3bf5; background: #f2edff; font-size: 22px; font-weight: 800; }
    h1, h2, h3, p { margin: 0; }
    .company { font-size: 17px; font-weight: 800; }
    .muted { margin-top: 4px; color: #697386; }
    .heading { text-align: right; }
    .heading h1 { color: #6d3bf5; font-size: 22px; text-transform: uppercase; }
    .number-label { margin-top: 7px; font-size: 13px; font-weight: 800; }
    .draft { margin-top: 7px; color: #b45309; font-size: 9px; font-weight: 800; letter-spacing: 1px; }
    .subject { margin-top: 18px; padding: 12px; color: #4c1d95; background: #f2edff; border-radius: 7px; font-size: 13px; font-weight: 700; }
    .details { display: flex; gap: 14px; margin: 18px 0; }
    .party, .dates { padding: 13px; border: 1px solid #e2e6ed; border-radius: 7px; }
    .party { flex: 1; }
    .dates { width: 42%; }
    .label { margin: 0 0 4px; color: #697386; font-size: 8px; font-weight: 800; letter-spacing: .6px; text-transform: uppercase; }
    .party-name { margin-bottom: 5px; font-size: 15px; font-weight: 800; }
    .contact { margin-top: 3px; color: #697386; line-height: 1.45; }
    .value { margin-bottom: 9px; font-weight: 700; }
    table { width: 100%; border-collapse: collapse; }
    thead { color: #fff; background: #6d3bf5; text-align: left; }
    th { padding: 9px 8px; font-size: 9px; text-transform: uppercase; }
    td { padding: 11px 8px; border-bottom: 1px solid #e2e6ed; vertical-align: top; }
    td small { display: block; margin-top: 4px; color: #697386; line-height: 1.4; }
    .number { text-align: right; white-space: nowrap; }
    .summary { width: 44%; margin: 18px 0 18px auto; }
    .summary-row { display: flex; justify-content: space-between; padding: 6px 0; }
    .grand { margin-top: 5px; padding-top: 10px; border-top: 2px solid #6d3bf5; color: #4c1d95; font-size: 14px; font-weight: 800; }
    .copy { margin-top: 14px; padding: 12px; border: 1px solid #e2e6ed; border-radius: 7px; }
    .copy h3 { margin-bottom: 6px; font-size: 10px; text-transform: uppercase; }
    .copy p { color: #4b5563; line-height: 1.55; white-space: pre-wrap; }
    footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #e2e6ed; color: #697386; font-size: 8px; text-align: center; }
  </style></head><body>
    <header><div class="brand">${logo}<div><div class="company">${escapeHtml(document.companyName)}</div><div class="muted">Quotation document</div></div></div>
      <div class="heading"><h1>${escapeHtml(document.documentTitle)}</h1><div class="number-label">${escapeHtml(document.number)}</div>${provisional ? `<div class="draft">${provisional}</div>` : ''}</div></header>
    ${document.subject ? `<div class="subject">${escapeHtml(document.subject)}</div>` : ''}
    <section class="details"><div class="party"><div class="label">${escapeHtml(document.partyLabel)}</div><div class="party-name">${escapeHtml(document.partyName)}</div>${document.partyEmail ? `<div class="contact">${escapeHtml(document.partyEmail)}</div>` : ''}${document.partyPhone ? `<div class="contact">${escapeHtml(document.partyPhone)}</div>` : ''}${document.partyAddress ? `<div class="contact">${escapeHtml(document.partyAddress)}</div>` : ''}</div>
      <div class="dates"><div class="label">Quotation date</div><div class="value">${escapeHtml(document.quotationDate || '-')}</div>${document.expiryDate ? `<div class="label">Expiry date</div><div class="value">${escapeHtml(document.expiryDate)}</div>` : ''}${document.referenceNumber ? `<div class="label">Reference</div><div class="value">${escapeHtml(document.referenceNumber)}</div>` : ''}</div></section>
    <table><thead><tr><th>Item</th><th class="number">Qty</th><th class="number">Rate</th><th class="number">Amount</th></tr></thead><tbody>${rows}</tbody></table>
    <section class="summary"><div class="summary-row"><span>Subtotal</span><strong>${money(document, document.subtotal)}</strong></div>${document.vatEnabled ? `<div class="summary-row"><span>VAT (${VAT_RATE}%)</span><strong>${money(document, document.vatAmount)}</strong></div>` : ''}<div class="summary-row grand"><span>Quotation total</span><span>${money(document, document.total)}</span></div></section>
    ${copyBlock('Terms & conditions', document.termsAndConditions)}${copyBlock('Notes', document.notes)}
    <footer>Generated from the quotation stored on this device. Paper size: A4.</footer>
  </body></html>`;
}

export function safeQuotationPdfFilename(document: QuotationOfflineDocument): string {
  const provisional = document.syncStatus === 'synced' ? '' : '-provisional';
  return sanitizeInvoicePdfFileName(
    `ballie-${document.documentTitle}-${document.number}${provisional}`,
  );
}
