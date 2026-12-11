import { roundCurrency } from './document-currency';
export type DecimalInput = string | number;

export type InvoiceLineDraft = {
  productSyncUuid: string;
  name: string;
  description: string;
  quantity: DecimalInput;
  rate: DecimalInput;
  /** @deprecated Web-compatible invoices use signed ledger adjustments instead. */
  discount: DecimalInput;
  /** @deprecated Web-compatible invoices use one invoice tax code instead. */
  vatRate: DecimalInput;
};

export type InvoiceLedgerAdjustmentDraft = {
  ledgerAccountId: string | number;
  amount: DecimalInput;
  narration?: string | null;
};

export type InvoiceVoucherType = {
  id?: string | number | null;
  code?: string | null;
  entry_template?: string | null;
  entryTemplate?: string | null;
  parent_id?: string | number | null;
  parentId?: string | number | null;
  parent_code?: string | null;
  parentCode?: string | null;
  parent?: InvoiceVoucherType | null;
};

export type InvoiceFamily =
  'sales_invoice' | 'sales_return' | 'purchase_invoice' | 'purchase_return';

export type InvoicePartyKind = 'customer' | 'vendor';

export type InvoiceVatAppliesTo = 'items_only' | 'items_and_charges';

export type InvoiceTaxTreatment = 'standard' | 'zero_rated' | 'exempt' | 'out_of_scope';

export type InvoiceTaxRate = {
  id: string | number;
  code?: string | null;
  name?: string | null;
  rate: DecimalInput;
  treatment: InvoiceTaxTreatment | string;
  applies_to?: 'sales' | 'purchases' | 'both' | string | null;
  sales_ledger_account_id?: string | number | null;
  purchase_ledger_account_id?: string | number | null;
  is_default?: boolean;
  is_active?: boolean;
  effective_from?: string | null;
  effective_to?: string | null;
};

export type InvoiceVatCalculationInput = {
  currencyCode?: string;
  enabled: boolean;
  taxRate?: InvoiceTaxRate | null;
  appliesTo: InvoiceVatAppliesTo;
};

export type InvoiceVoucherTypeClassification = {
  isInvoice: boolean;
  family: InvoiceFamily | null;
  rootCode: 'SV' | 'SR' | 'PUR' | 'PR' | null;
  partyKind: InvoicePartyKind | null;
};

export type InvoiceDraftIssue = {
  code: string;
  path: string;
  message: string;
};

export type InvoiceLineCalculation = {
  valid: boolean;
  issues: InvoiceDraftIssue[];
  quantity: number | null;
  rate: number | null;
  discount: number | null;
  vatRate: number | null;
  grossAmount: number | null;
  taxableAmount: number | null;
  vatAmount: number | null;
  totalAmount: number | null;
};

export type InvoiceTotalsCalculation = {
  valid: boolean;
  issues: InvoiceDraftIssue[];
  lines: InvoiceLineCalculation[];
  subtotal: number | null;
  discountTotal: number | null;
  netSubtotal: number | null;
  vatTotal: number | null;
  vatBase: number | null;
  vatRate: number | null;
  vatTreatment: string | null;
  adjustmentsTotal: number | null;
  grandTotal: number | null;
};

export type InvoiceDraftInput = {
  transactionCurrencyCode?: string;
  reviewedCurrencyRateId?: number | null;
  voucherType: InvoiceVoucherType | null;
  voucherTypes?: readonly InvoiceVoucherType[];
  invoiceDate: string;
  dueDate?: string | null;
  partySyncUuid: string;
  referenceNumber?: string | null;
  narration?: string | null;
  termsLabel?: string | null;
  termsAndConditions?: string | null;
  notesLabel?: string | null;
  notes?: string | null;
  lines: readonly InvoiceLineDraft[];
  additionalLedgerAdjustments?: readonly InvoiceLedgerAdjustmentDraft[];
  vatEnabled?: boolean;
  taxRate?: InvoiceTaxRate | null;
  vatAppliesTo?: InvoiceVatAppliesTo;
  status: 'draft' | 'posted';
  provisionalNumber: string;
};

export type InvoiceDraftValidation = {
  valid: boolean;
  issues: InvoiceDraftIssue[];
  totals: InvoiceTotalsCalculation;
  voucherType: InvoiceVoucherTypeClassification;
};

export type InvoiceSyncLinePayload = {
  product_sync_uuid: string;
  description: string;
  quantity: number;
  rate: number;
  discount: number;
  vat_rate: number;
};

export type InvoiceSyncLedgerAdjustmentPayload = {
  ledger_account_id: number;
  amount: number;
  narration: string | null;
};

type InvoiceSyncPayloadBase = {
  transaction_currency_code?: string;
  reviewed_currency_rate_id?: number | null;
  voucher_type_id: number;
  voucher_type_code: string;
  voucher_date: string;
  due_date: string | null;
  reference_number: string | null;
  narration: string | null;
  terms_label: string | null;
  terms_and_conditions: string | null;
  notes_label: string | null;
  notes: string | null;
  items: InvoiceSyncLinePayload[];
  additional_ledger_accounts: InvoiceSyncLedgerAdjustmentPayload[];
  vat_enabled: boolean;
  vat_amount: number;
  vat_applies_to: InvoiceVatAppliesTo;
  tax_rate_id: number | null;
  status: 'draft' | 'posted';
  client_voucher_number: string;
};

export type InvoiceSyncPayload =
  | (InvoiceSyncPayloadBase & { customer_sync_uuid: string })
  | (InvoiceSyncPayloadBase & { vendor_sync_uuid: string });

export type InvoicePayloadBuildResult =
  | { ok: true; payload: InvoiceSyncPayload; totals: InvoiceTotalsCalculation }
  | { ok: false; issues: InvoiceDraftIssue[]; totals: InvoiceTotalsCalculation };

const DECIMAL_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const FAMILY_BY_ROOT = {
  SV: { family: 'sales_invoice', partyKind: 'customer' },
  SR: { family: 'sales_return', partyKind: 'customer' },
  PUR: { family: 'purchase_invoice', partyKind: 'vendor' },
  PR: { family: 'purchase_return', partyKind: 'vendor' },
} as const;

type InvoiceRootCode = keyof typeof FAMILY_BY_ROOT;

const CORE_INVOICE_TYPE_DISPLAY_ORDER: readonly InvoiceRootCode[] = ['SV', 'PUR', 'SR', 'PR'];

function issue(code: string, path: string, message: string): InvoiceDraftIssue {
  return { code, path, message };
}

function optionalText(value: string | null | undefined): string | null {
  const normalized = value?.trim() ?? '';
  return normalized || null;
}

function voucherTypeId(type: InvoiceVoucherType | null): number | null {
  if (!type) return null;
  const raw = type.id;
  if (typeof raw === 'number') return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function ledgerAccountId(value: string | number): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (!/^\d+$/.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function normalizedVoucherCode(value: string | null | undefined): string {
  return value?.trim().toUpperCase() ?? '';
}

function familyRootFromCode(value: string | null | undefined): InvoiceRootCode | null {
  const code = normalizedVoucherCode(value);
  if (!code) return null;

  // Longest root first prevents the purchase parent PUR from being confused
  // with the shorter purchase-return root PR.
  const roots: readonly InvoiceRootCode[] = ['PUR', 'SV', 'SR', 'PR'];
  for (const root of roots) {
    if (code === root || new RegExp(`^${root}[-_/.]`).test(code)) return root;
  }
  return null;
}

function typeTemplate(type: InvoiceVoucherType): string {
  return String(type.entry_template ?? type.entryTemplate ?? '')
    .trim()
    .toLowerCase();
}

function typeParentId(type: InvoiceVoucherType): string | null {
  const value = type.parent_id ?? type.parentId;
  return value == null ? null : String(value);
}

/** Formats a Date using the device's local calendar, never UTC conversion. */
export function localCalendarDate(date: Date = new Date()): string {
  if (!Number.isFinite(date.getTime())) throw new RangeError('A valid date is required.');
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Strictly validates a real YYYY-MM-DD calendar date. */
export function isCalendarDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;

  const candidate = new Date(0);
  candidate.setHours(0, 0, 0, 0);
  candidate.setFullYear(year, month - 1, day);
  return (
    candidate.getFullYear() === year &&
    candidate.getMonth() === month - 1 &&
    candidate.getDate() === day
  );
}

/** Parses plain decimal input and rejects blanks, grouping separators and non-finite values. */
export function parseFiniteDecimal(value: DecimalInput | null | undefined): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return Object.is(value, -0) ? 0 : value;
  }
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  if (!normalized || !DECIMAL_PATTERN.test(normalized)) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  return Object.is(parsed, -0) ? 0 : parsed;
}

/** Rounds monetary values to two decimals, with half values rounded away from zero. */
export function roundToTwoDecimals(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError('A finite value is required.');
  const absolute = Math.abs(value);
  const rounded = Math.round((absolute + Number.EPSILON) * 100) / 100;
  const result = Math.sign(value) * rounded;
  return Object.is(result, -0) ? 0 : result;
}

function tryRound(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  const rounded = roundToTwoDecimals(value);
  return Number.isFinite(rounded) ? rounded : null;
}

function sumMoney(values: readonly number[]): number | null {
  return tryRound(values.reduce((sum, value) => sum + value, 0));
}

export function classifyInvoiceVoucherType(
  type: InvoiceVoucherType | null | undefined,
  allTypes: readonly InvoiceVoucherType[] = [],
): InvoiceVoucherTypeClassification {
  if (!type) return { isInvoice: false, family: null, rootCode: null, partyKind: null };

  const byId = new Map<string, InvoiceVoucherType>();
  for (const candidate of allTypes) {
    if (candidate.id != null) byId.set(String(candidate.id), candidate);
  }

  let current: InvoiceVoucherType | null | undefined = type;
  let invoiceTemplateSeen = false;
  const visited = new Set<InvoiceVoucherType>();

  for (let depth = 0; current && depth < 20 && !visited.has(current); depth += 1) {
    visited.add(current);
    invoiceTemplateSeen ||= typeTemplate(current) === 'invoice';

    const root =
      familyRootFromCode(current.code) ??
      familyRootFromCode(current.parent_code ?? current.parentCode);
    if (root) {
      const definition = FAMILY_BY_ROOT[root];
      return {
        isInvoice: true,
        family: definition.family,
        rootCode: root,
        partyKind: definition.partyKind,
      };
    }

    current = current.parent ?? (typeParentId(current) ? byId.get(typeParentId(current)!) : null);
  }

  return {
    isInvoice: invoiceTemplateSeen,
    family: null,
    rootCode: null,
    partyKind: null,
  };
}

export function isInvoiceVoucherType(
  type: InvoiceVoucherType | null | undefined,
  allTypes: readonly InvoiceVoucherType[] = [],
): boolean {
  return classifyInvoiceVoucherType(type, allTypes).isInvoice;
}

export function invoicePartyKindForVoucherType(
  type: InvoiceVoucherType | null | undefined,
  allTypes: readonly InvoiceVoucherType[] = [],
): InvoicePartyKind | null {
  return classifyInvoiceVoucherType(type, allTypes).partyKind;
}

export function filterInvoiceVoucherTypes(
  types: readonly InvoiceVoucherType[],
): InvoiceVoucherType[] {
  return types.filter((type) => isInvoiceVoucherType(type, types));
}

/**
 * Keeps the four core invoice types in workflow order instead of allowing
 * catalog/name sorting to separate Sales from Purchase. Custom invoice types
 * retain their original relative order after the core types.
 */
export function sortInvoiceVoucherTypesForDisplay(
  types: readonly InvoiceVoucherType[],
): InvoiceVoucherType[] {
  return types
    .map((type, originalIndex) => ({ type, originalIndex }))
    .sort((left, right) => {
      const leftRank = CORE_INVOICE_TYPE_DISPLAY_ORDER.indexOf(
        normalizedVoucherCode(left.type.code) as InvoiceRootCode,
      );
      const rightRank = CORE_INVOICE_TYPE_DISPLAY_ORDER.indexOf(
        normalizedVoucherCode(right.type.code) as InvoiceRootCode,
      );
      const normalizedLeftRank =
        leftRank === -1 ? CORE_INVOICE_TYPE_DISPLAY_ORDER.length : leftRank;
      const normalizedRightRank =
        rightRank === -1 ? CORE_INVOICE_TYPE_DISPLAY_ORDER.length : rightRank;

      return normalizedLeftRank - normalizedRightRank || left.originalIndex - right.originalIndex;
    })
    .map(({ type }) => type);
}

export function calculateInvoiceLine(
  line: InvoiceLineDraft,
  currencyCode?: string,
): InvoiceLineCalculation {
  const issues: InvoiceDraftIssue[] = [];
  const parsedQuantity = parseFiniteDecimal(line.quantity);
  const quantity =
    parsedQuantity === null
      ? null
      : currencyCode
        ? Math.round(parsedQuantity * 1e4) / 1e4
        : parsedQuantity;
  const parsedRate = parseFiniteDecimal(line.rate);
  const rate =
    parsedRate === null
      ? null
      : currencyCode
        ? Math.round(parsedRate * 1e6) / 1e6
        : tryRound(parsedRate);

  if (!line.productSyncUuid.trim()) {
    issues.push(issue('product_required', 'productSyncUuid', 'Choose a product or service.'));
  }
  if (quantity === null)
    issues.push(issue('quantity_invalid', 'quantity', 'Enter a valid quantity.'));
  else if (quantity <= 0)
    issues.push(issue('quantity_non_positive', 'quantity', 'Quantity must be greater than zero.'));
  if (parsedRate === null) issues.push(issue('rate_invalid', 'rate', 'Enter a valid rate.'));
  else if (rate === null) issues.push(issue('rate_out_of_range', 'rate', 'Rate is too large.'));
  else if (rate < 0) issues.push(issue('rate_negative', 'rate', 'Rate cannot be negative.'));

  let grossAmount: number | null = null;
  if (quantity !== null && quantity > 0 && rate !== null && rate >= 0) {
    grossAmount = currencyCode
      ? roundCurrency(quantity * rate, currencyCode)
      : tryRound(quantity * rate);
    if (grossAmount === null) {
      issues.push(issue('line_amount_out_of_range', 'rate', 'This line amount is too large.'));
    }
  }

  // The web invoice keeps each line at quantity x rate. Discounts/charges are
  // signed ledger rows and VAT is calculated once from the selected tax code.
  const taxableAmount = grossAmount;
  const totalAmount = grossAmount;

  return {
    valid: issues.length === 0,
    issues,
    quantity,
    rate,
    discount: 0,
    vatRate: 0,
    grossAmount,
    taxableAmount,
    vatAmount: 0,
    totalAmount,
  };
}

export function calculateInvoiceTotals(
  lines: readonly InvoiceLineDraft[],
  adjustments: readonly InvoiceLedgerAdjustmentDraft[] = [],
  vat: InvoiceVatCalculationInput = { enabled: false, appliesTo: 'items_only' },
): InvoiceTotalsCalculation {
  const calculatedLines = lines.map((line) => calculateInvoiceLine(line, vat.currencyCode));
  const issues = calculatedLines.flatMap((line, index) =>
    line.issues.map((entry) => ({
      ...entry,
      path: `lines.${index}.${entry.path}`,
    })),
  );

  const adjustmentAmounts: number[] = [];
  adjustments.forEach((adjustment, index) => {
    const accountId = ledgerAccountId(adjustment.ledgerAccountId);
    const amount = parseFiniteDecimal(adjustment.amount);
    if (accountId === null) {
      issues.push(
        issue(
          'ledger_account_required',
          `additionalLedgerAdjustments.${index}.ledgerAccountId`,
          'Choose a valid ledger account.',
        ),
      );
    }
    if (amount === null) {
      issues.push(
        issue(
          'adjustment_amount_invalid',
          `additionalLedgerAdjustments.${index}.amount`,
          'Enter a valid adjustment amount.',
        ),
      );
    } else {
      const rounded = vat.currencyCode ? roundCurrency(amount, vat.currencyCode) : tryRound(amount);
      if (rounded === null) {
        issues.push(
          issue(
            'adjustment_amount_out_of_range',
            `additionalLedgerAdjustments.${index}.amount`,
            'This adjustment amount is too large.',
          ),
        );
      } else {
        adjustmentAmounts.push(rounded);
      }
    }
  });

  const grossValues = calculatedLines.map((line) => line.grossAmount);
  const subtotal = grossValues.every((value): value is number => value !== null)
    ? sumMoney(grossValues)
    : null;
  const discountTotal = subtotal === null ? null : 0;
  const netSubtotal = subtotal;
  const adjustmentsTotal =
    adjustmentAmounts.length === adjustments.length ? sumMoney(adjustmentAmounts) : null;

  const treatment = vat.taxRate?.treatment ?? null;
  const parsedVatRate = vat.enabled && vat.taxRate ? parseFiniteDecimal(vat.taxRate.rate) : 0;
  // Tax master rates can carry four decimal places; only the calculated
  // currency amount is rounded to two decimals.
  const vatRate = parsedVatRate;
  if (vat.enabled && !vat.taxRate) {
    issues.push(issue('tax_rate_required', 'taxRate', 'Choose a VAT tax code.'));
  } else if (vat.enabled && (vatRate === null || vatRate < 0 || vatRate > 100)) {
    issues.push(issue('tax_rate_invalid', 'taxRate', 'Choose a valid VAT tax code.'));
  }

  const vatBase =
    subtotal === null || adjustmentsTotal === null
      ? null
      : tryRound(
          Math.max(
            vat.appliesTo === 'items_and_charges' ? subtotal + adjustmentsTotal : subtotal,
            0,
          ),
        );
  const vatTotal = !vat.enabled
    ? 0
    : vatBase === null || vatRate === null || !treatment
      ? null
      : treatment === 'standard'
        ? vat.currencyCode
          ? roundCurrency((vatBase * vatRate) / 100, vat.currencyCode)
          : tryRound((vatBase * vatRate) / 100)
        : 0;
  const grandTotal =
    netSubtotal === null || vatTotal === null || adjustmentsTotal === null
      ? null
      : tryRound(netSubtotal + vatTotal + adjustmentsTotal);

  if (grandTotal !== null && grandTotal < 0) {
    issues.push(
      issue('total_negative', 'additionalLedgerAdjustments', 'Invoice total cannot be negative.'),
    );
  }
  if (
    calculatedLines.every((line) => line.valid) &&
    adjustmentsTotal !== null &&
    (subtotal === null ||
      discountTotal === null ||
      netSubtotal === null ||
      vatTotal === null ||
      grandTotal === null)
  ) {
    issues.push(issue('invoice_total_out_of_range', 'lines', 'Invoice total is too large.'));
  }

  return {
    valid: issues.length === 0,
    issues,
    lines: calculatedLines,
    subtotal,
    discountTotal,
    netSubtotal,
    vatTotal,
    vatBase,
    vatRate,
    vatTreatment: treatment,
    adjustmentsTotal,
    grandTotal,
  };
}

export function validateInvoiceDraft(input: InvoiceDraftInput): InvoiceDraftValidation {
  const issues: InvoiceDraftIssue[] = [];
  const classification = classifyInvoiceVoucherType(input.voucherType, input.voucherTypes);
  const vatAppliesTo = input.vatAppliesTo ?? 'items_only';
  const totals = calculateInvoiceTotals(input.lines, input.additionalLedgerAdjustments, {
    currencyCode: input.transactionCurrencyCode,
    enabled: input.vatEnabled === true,
    taxRate: input.taxRate,
    appliesTo: vatAppliesTo,
  });

  if (!input.voucherType) {
    issues.push(issue('voucher_type_required', 'voucherType', 'Choose an invoice type.'));
  } else {
    if (!classification.isInvoice) {
      issues.push(issue('voucher_type_not_invoice', 'voucherType', 'Choose a valid invoice type.'));
    } else if (!classification.partyKind) {
      issues.push(
        issue(
          'voucher_type_party_unknown',
          'voucherType',
          'This invoice type is not linked to a customer or vendor family.',
        ),
      );
    }
    if (voucherTypeId(input.voucherType) === null) {
      issues.push(
        issue('voucher_type_id_required', 'voucherType', 'Invoice type is missing its server ID.'),
      );
    }
    if (!normalizedVoucherCode(input.voucherType.code)) {
      issues.push(
        issue('voucher_type_code_required', 'voucherType', 'Invoice type is missing its code.'),
      );
    }
  }

  if (!isCalendarDate(input.invoiceDate)) {
    issues.push(issue('invoice_date_invalid', 'invoiceDate', 'Enter a valid invoice date.'));
  }
  if (input.dueDate) {
    if (!isCalendarDate(input.dueDate)) {
      issues.push(issue('due_date_invalid', 'dueDate', 'Enter a valid due date.'));
    } else if (isCalendarDate(input.invoiceDate) && input.dueDate < input.invoiceDate) {
      issues.push(
        issue('due_date_before_invoice', 'dueDate', 'Due date cannot be before the invoice date.'),
      );
    }
  }
  if (!input.partySyncUuid.trim()) {
    issues.push(issue('party_required', 'partySyncUuid', 'Choose a customer or vendor.'));
  }
  if (input.vatEnabled && input.taxRate && ledgerAccountId(input.taxRate.id) === null) {
    issues.push(
      issue('tax_rate_id_required', 'taxRate', 'The VAT tax code is missing its server ID.'),
    );
  }
  if (vatAppliesTo !== 'items_only' && vatAppliesTo !== 'items_and_charges') {
    issues.push(issue('vat_applies_to_invalid', 'vatAppliesTo', 'Choose what VAT applies to.'));
  }
  if (input.lines.length === 0) {
    issues.push(issue('lines_required', 'lines', 'Add at least one product or service.'));
  } else if (!totals.lines.some((line) => line.valid)) {
    issues.push(issue('no_valid_lines', 'lines', 'Add at least one valid invoice line.'));
  }
  if (!input.provisionalNumber.trim()) {
    issues.push(
      issue(
        'provisional_number_required',
        'provisionalNumber',
        'A provisional number is required.',
      ),
    );
  }
  if (input.status !== 'draft' && input.status !== 'posted') {
    issues.push(issue('status_invalid', 'status', 'Invoice status must be draft or posted.'));
  }

  issues.push(...totals.issues);
  return {
    valid: issues.length === 0,
    issues,
    totals,
    voucherType: classification,
  };
}

export function buildInvoiceSyncPayload(input: InvoiceDraftInput): InvoicePayloadBuildResult {
  const validation = validateInvoiceDraft(input);
  if (!validation.valid || !input.voucherType || !validation.voucherType.partyKind) {
    return { ok: false, issues: validation.issues, totals: validation.totals };
  }

  const typeId = voucherTypeId(input.voucherType);
  const typeCode = normalizedVoucherCode(input.voucherType.code);
  const vatAmount = validation.totals.vatTotal;
  const taxRateId = input.vatEnabled && input.taxRate ? ledgerAccountId(input.taxRate.id) : null;
  if (
    typeId === null ||
    !typeCode ||
    vatAmount === null ||
    (input.vatEnabled && taxRateId === null)
  ) {
    return {
      ok: false,
      issues: [
        issue('payload_not_buildable', 'voucherType', 'Invoice payload could not be built.'),
      ],
      totals: validation.totals,
    };
  }

  const items = input.lines.map((line, index): InvoiceSyncLinePayload => {
    const calculated = validation.totals.lines[index];
    return {
      product_sync_uuid: line.productSyncUuid.trim(),
      description: line.description.trim() || line.name.trim(),
      quantity: calculated.quantity!,
      rate: input.transactionCurrencyCode ? calculated.rate! : roundToTwoDecimals(calculated.rate!),
      discount: 0,
      vat_rate: 0,
    };
  });
  const additionalLedgerAccounts = (input.additionalLedgerAdjustments ?? []).map(
    (adjustment): InvoiceSyncLedgerAdjustmentPayload => ({
      ledger_account_id: ledgerAccountId(adjustment.ledgerAccountId)!,
      amount: roundCurrency(parseFiniteDecimal(adjustment.amount)!, input.transactionCurrencyCode),
      narration: optionalText(adjustment.narration),
    }),
  );

  const base: InvoiceSyncPayloadBase = {
    ...(input.transactionCurrencyCode
      ? {
          transaction_currency_code: input.transactionCurrencyCode,
          reviewed_currency_rate_id: input.reviewedCurrencyRateId,
        }
      : {}),
    voucher_type_id: typeId,
    voucher_type_code: typeCode,
    voucher_date: input.invoiceDate,
    due_date: optionalText(input.dueDate),
    reference_number: optionalText(input.referenceNumber),
    narration: optionalText(input.narration),
    terms_label: optionalText(input.termsLabel),
    terms_and_conditions: optionalText(input.termsAndConditions),
    notes_label: optionalText(input.notesLabel),
    notes: optionalText(input.notes),
    items,
    additional_ledger_accounts: additionalLedgerAccounts,
    vat_enabled: input.vatEnabled === true,
    vat_amount: vatAmount,
    vat_applies_to: input.vatAppliesTo ?? 'items_only',
    tax_rate_id: taxRateId,
    status: input.status,
    client_voucher_number: input.provisionalNumber.trim(),
  };

  const payload: InvoiceSyncPayload =
    validation.voucherType.partyKind === 'customer'
      ? { ...base, customer_sync_uuid: input.partySyncUuid.trim() }
      : { ...base, vendor_sync_uuid: input.partySyncUuid.trim() };

  return { ok: true, payload, totals: validation.totals };
}
