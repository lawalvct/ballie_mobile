import {
  isCalendarDate,
  parseFiniteDecimal,
  roundToTwoDecimals,
  type DecimalInput,
} from '@/features/documents/invoice-draft';

export type QuotationVatAppliesTo = 'items' | 'items_and_charges';

export type QuotationDraftLine = {
  productSyncUuid: string;
  description?: string | null;
  quantity: DecimalInput;
  rate: DecimalInput;
  discount?: DecimalInput | null;
  tax?: DecimalInput | null;
  isTaxInclusive?: boolean;
};

/**
 * A mobile quotation is create-only and draft-only. The server assigns its
 * official number and forces draft status; posting is deliberately not an
 * input to this model.
 */
export type QuotationDraftInput = {
  transactionCurrencyCode?: string;
  reviewedCurrencyRateId?: number | null;
  quotationDate: string;
  expiryDate?: string | null;
  customerSyncUuid?: string | null;
  vendorSyncUuid?: string | null;
  referenceNumber?: string | null;
  subject?: string | null;
  documentTitle?: string | null;
  termsAndConditions?: string | null;
  notes?: string | null;
  vatEnabled?: boolean;
  vatAppliesTo?: QuotationVatAppliesTo;
  lines: readonly QuotationDraftLine[];
  provisionalNumber?: string | null;
};

export type QuotationDraftIssue = {
  code: string;
  path: string;
  message: string;
};

export type QuotationDraftValidation = {
  valid: boolean;
  issues: QuotationDraftIssue[];
};

export type QuotationSyncLinePayload = {
  product_sync_uuid: string;
  description: string | null;
  quantity: number;
  rate: number;
  discount: number;
  tax: number;
  is_tax_inclusive: boolean;
};

type QuotationSyncPayloadBase = {
  transaction_currency_code?: string;
  reviewed_currency_rate_id?: number | null;
  quotation_date: string;
  expiry_date: string | null;
  reference_number: string | null;
  subject: string | null;
  document_title: string | null;
  terms_and_conditions: string | null;
  notes: string | null;
  vat_enabled: boolean;
  vat_applies_to: QuotationVatAppliesTo;
  items: QuotationSyncLinePayload[];
  client_quotation_number: string | null;
};

export type QuotationSyncPayload =
  | (QuotationSyncPayloadBase & {
      customer_sync_uuid: string;
    })
  | (QuotationSyncPayloadBase & {
      vendor_sync_uuid: string;
    });

export type QuotationPayloadBuildResult =
  { ok: true; payload: QuotationSyncPayload } | { ok: false; issues: QuotationDraftIssue[] };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function issue(code: string, path: string, message: string): QuotationDraftIssue {
  return { code, path, message };
}

function optionalText(value: string | null | undefined): string | null {
  const normalized = value?.trim() ?? '';
  return normalized || null;
}

function optionalDecimal(value: DecimalInput | null | undefined): number | null {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) {
    return 0;
  }
  return parseFiniteDecimal(value);
}

function normalizedMoney(value: DecimalInput | null | undefined): number | null {
  const parsed = optionalDecimal(value);
  if (parsed === null) return null;
  const rounded = roundToTwoDecimals(parsed);
  return Number.isFinite(rounded) ? rounded : null;
}

function validateOptionalTextLength(
  issues: QuotationDraftIssue[],
  value: string | null | undefined,
  path: string,
  max: number,
  label: string,
): void {
  const normalized = optionalText(value);
  if (normalized && normalized.length > max) {
    issues.push(issue(`${path}_too_long`, path, `${label} cannot exceed ${max} characters.`));
  }
}

function validateLine(line: QuotationDraftLine, index: number): QuotationDraftIssue[] {
  const issues: QuotationDraftIssue[] = [];
  const path = `lines.${index}`;
  const productSyncUuid = line.productSyncUuid.trim();
  const quantity = parseFiniteDecimal(line.quantity);
  const rate = normalizedMoney(line.rate);
  const discount = normalizedMoney(line.discount);
  const tax = normalizedMoney(line.tax);

  if (!productSyncUuid) {
    issues.push(
      issue('product_required', `${path}.productSyncUuid`, 'Choose a product or service.'),
    );
  } else if (!UUID_PATTERN.test(productSyncUuid)) {
    issues.push(
      issue(
        'product_sync_uuid_invalid',
        `${path}.productSyncUuid`,
        'The selected product is missing a valid sync identifier.',
      ),
    );
  }

  if (quantity === null) {
    issues.push(issue('quantity_invalid', `${path}.quantity`, 'Enter a valid quantity.'));
  } else if (quantity < 0.0001) {
    issues.push(
      issue('quantity_non_positive', `${path}.quantity`, 'Quantity must be greater than zero.'),
    );
  }

  if (rate === null) {
    issues.push(issue('rate_invalid', `${path}.rate`, 'Enter a valid rate.'));
  } else if (rate < 0) {
    issues.push(issue('rate_negative', `${path}.rate`, 'Rate cannot be negative.'));
  }

  if (discount === null) {
    issues.push(issue('discount_invalid', `${path}.discount`, 'Enter a valid discount.'));
  } else if (discount < 0) {
    issues.push(issue('discount_negative', `${path}.discount`, 'Discount cannot be negative.'));
  }

  if (tax === null) {
    issues.push(issue('tax_invalid', `${path}.tax`, 'Enter a valid tax amount.'));
  } else if (tax < 0) {
    issues.push(issue('tax_negative', `${path}.tax`, 'Tax cannot be negative.'));
  }

  if (line.isTaxInclusive !== undefined && typeof line.isTaxInclusive !== 'boolean') {
    issues.push(
      issue('tax_inclusive_invalid', `${path}.isTaxInclusive`, 'Tax-inclusive must be on or off.'),
    );
  }

  return issues;
}

export function validateQuotationDraft(input: QuotationDraftInput): QuotationDraftValidation {
  const issues: QuotationDraftIssue[] = [];
  const quotationDate = input.quotationDate.trim();
  const expiryDate = optionalText(input.expiryDate);
  const customerSyncUuid = optionalText(input.customerSyncUuid);
  const vendorSyncUuid = optionalText(input.vendorSyncUuid);

  if (!isCalendarDate(quotationDate)) {
    issues.push(issue('quotation_date_invalid', 'quotationDate', 'Enter a valid quotation date.'));
  }

  if (expiryDate) {
    if (!isCalendarDate(expiryDate)) {
      issues.push(issue('expiry_date_invalid', 'expiryDate', 'Enter a valid expiry date.'));
    } else if (isCalendarDate(quotationDate) && expiryDate < quotationDate) {
      issues.push(
        issue(
          'expiry_date_before_quotation',
          'expiryDate',
          'Expiry date cannot be before the quotation date.',
        ),
      );
    }
  }

  if (!customerSyncUuid && !vendorSyncUuid) {
    issues.push(issue('party_required', 'party', 'Choose a customer or vendor.'));
  } else if (customerSyncUuid && vendorSyncUuid) {
    issues.push(
      issue('party_conflict', 'party', 'Choose either a customer or a vendor, not both.'),
    );
  }

  if (customerSyncUuid && !UUID_PATTERN.test(customerSyncUuid)) {
    issues.push(
      issue(
        'customer_sync_uuid_invalid',
        'customerSyncUuid',
        'The selected customer is missing a valid sync identifier.',
      ),
    );
  }
  if (vendorSyncUuid && !UUID_PATTERN.test(vendorSyncUuid)) {
    issues.push(
      issue(
        'vendor_sync_uuid_invalid',
        'vendorSyncUuid',
        'The selected vendor is missing a valid sync identifier.',
      ),
    );
  }

  validateOptionalTextLength(issues, input.referenceNumber, 'referenceNumber', 255, 'Reference');
  validateOptionalTextLength(issues, input.subject, 'subject', 500, 'Subject');
  validateOptionalTextLength(issues, input.documentTitle, 'documentTitle', 255, 'Document title');
  validateOptionalTextLength(
    issues,
    input.provisionalNumber,
    'provisionalNumber',
    64,
    'Provisional number',
  );

  if (input.vatEnabled !== undefined && typeof input.vatEnabled !== 'boolean') {
    issues.push(issue('vat_enabled_invalid', 'vatEnabled', 'VAT must be on or off.'));
  }
  if (
    input.vatAppliesTo !== undefined &&
    input.vatAppliesTo !== 'items' &&
    input.vatAppliesTo !== 'items_and_charges'
  ) {
    issues.push(issue('vat_applies_to_invalid', 'vatAppliesTo', 'Choose what VAT applies to.'));
  }

  if (input.lines.length === 0) {
    issues.push(issue('lines_required', 'lines', 'Add at least one product or service.'));
  } else {
    issues.push(...input.lines.flatMap(validateLine));
  }

  return { valid: issues.length === 0, issues };
}

export function buildQuotationSyncPayload(input: QuotationDraftInput): QuotationPayloadBuildResult {
  const validation = validateQuotationDraft(input);
  if (!validation.valid) return { ok: false, issues: validation.issues };

  const customerSyncUuid = optionalText(input.customerSyncUuid);
  const vendorSyncUuid = optionalText(input.vendorSyncUuid);
  const base: QuotationSyncPayloadBase = {
    quotation_date: input.quotationDate.trim(),
    expiry_date: optionalText(input.expiryDate),
    reference_number: optionalText(input.referenceNumber),
    subject: optionalText(input.subject),
    document_title: optionalText(input.documentTitle),
    terms_and_conditions: optionalText(input.termsAndConditions),
    notes: optionalText(input.notes),
    vat_enabled: input.vatEnabled === true,
    vat_applies_to: input.vatAppliesTo ?? 'items',
    items: input.lines.map((line) => ({
      product_sync_uuid: line.productSyncUuid.trim(),
      description: optionalText(line.description),
      quantity: input.transactionCurrencyCode
        ? Math.round(parseFiniteDecimal(line.quantity)! * 1e4) / 1e4
        : parseFiniteDecimal(line.quantity)!,
      rate: input.transactionCurrencyCode
        ? Math.round(parseFiniteDecimal(line.rate)! * 1e6) / 1e6
        : normalizedMoney(line.rate)!,
      discount: normalizedMoney(line.discount)!,
      tax: normalizedMoney(line.tax)!,
      is_tax_inclusive: line.isTaxInclusive === true,
    })),
    client_quotation_number: optionalText(input.provisionalNumber),
  };

  return {
    ok: true,
    payload: customerSyncUuid
      ? { ...base, customer_sync_uuid: customerSyncUuid }
      : { ...base, vendor_sync_uuid: vendorSyncUuid! },
  };
}
