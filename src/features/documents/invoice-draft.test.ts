import {
  buildInvoiceSyncPayload,
  calculateInvoiceLine,
  calculateInvoiceTotals,
  classifyInvoiceVoucherType,
  filterInvoiceVoucherTypes,
  sortInvoiceVoucherTypesForDisplay,
  isCalendarDate,
  localCalendarDate,
  parseFiniteDecimal,
  roundToTwoDecimals,
  validateInvoiceDraft,
  type InvoiceDraftInput,
  type InvoiceLineDraft,
  type InvoiceTaxRate,
  type InvoiceVoucherType,
} from '@/features/documents/invoice-draft';

const salesParent: InvoiceVoucherType = {
  id: 10,
  code: 'SV',
  entry_template: 'invoice',
};

const salesChild: InvoiceVoucherType = {
  id: 11,
  code: 'SV-TAX',
  entry_template: 'invoice',
  parent_id: 10,
};

const validLine: InvoiceLineDraft = {
  productSyncUuid: 'b8ebbe80-a235-4bab-947c-93e69c07a1da',
  name: 'Packaging carton',
  description: 'Large packaging carton',
  quantity: '2',
  rate: '100',
  discount: '10',
  vatRate: '7.5',
};

const standardVat: InvoiceTaxRate = {
  id: 7,
  code: 'VAT-STD',
  name: 'VAT 7.5%',
  rate: 7.5,
  treatment: 'standard',
  applies_to: 'both',
  is_default: true,
};

function validDraft(overrides: Partial<InvoiceDraftInput> = {}): InvoiceDraftInput {
  return {
    voucherType: salesChild,
    voucherTypes: [salesParent, salesChild],
    invoiceDate: '2026-08-07',
    dueDate: '2026-08-21',
    partySyncUuid: '2e92e394-4cec-481a-b448-5c5a576dc166',
    referenceNumber: 'PO-42',
    narration: 'August supply',
    termsLabel: 'Terms & Conditions',
    termsAndConditions: 'Payment is due in 14 days.',
    notesLabel: 'Notes',
    notes: 'Thank you.',
    lines: [validLine],
    additionalLedgerAdjustments: [],
    vatEnabled: true,
    taxRate: standardVat,
    vatAppliesTo: 'items_only',
    status: 'draft',
    provisionalNumber: 'MOB-INV-001',
    ...overrides,
  };
}

describe('invoice draft dates and decimals', () => {
  it('formats the device-local calendar without converting through UTC', () => {
    const date = new Date(2026, 7, 7, 0, 5, 0);
    jest.spyOn(date, 'toISOString').mockImplementation(() => {
      throw new Error('UTC conversion must not be used');
    });

    expect(localCalendarDate(date)).toBe('2026-08-07');
  });

  it('strictly validates real calendar dates', () => {
    expect(isCalendarDate('2028-02-29')).toBe(true);
    expect(isCalendarDate('2027-02-29')).toBe(false);
    expect(isCalendarDate('2026-13-01')).toBe(false);
    expect(isCalendarDate('07/08/2026')).toBe(false);
  });

  it('parses only finite plain decimal input', () => {
    expect(parseFiniteDecimal(' .5 ')).toBe(0.5);
    expect(parseFiniteDecimal('-12.25')).toBe(-12.25);
    expect(parseFiniteDecimal(250.75)).toBe(250.75);
    expect(parseFiniteDecimal('')).toBeNull();
    expect(parseFiniteDecimal('1,000.00')).toBeNull();
    expect(parseFiniteDecimal('1e3')).toBeNull();
    expect(parseFiniteDecimal(Number.NaN)).toBeNull();
    expect(parseFiniteDecimal(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('rounds positive and negative monetary values to two decimals', () => {
    expect(roundToTwoDecimals(1.005)).toBe(1.01);
    expect(roundToTwoDecimals(-1.005)).toBe(-1.01);
    expect(roundToTwoDecimals(12.344)).toBe(12.34);
    expect(() => roundToTwoDecimals(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe('invoice calculations', () => {
  it('keeps each line at quantity multiplied by rate like the web invoice', () => {
    const result = calculateInvoiceLine({
      ...validLine,
      quantity: '2.5',
      rate: '10',
      discount: '2.50',
    });

    expect(result).toMatchObject({
      valid: true,
      quantity: 2.5,
      rate: 10,
      discount: 0,
      vatRate: 0,
      grossAmount: 25,
      taxableAmount: 25,
      vatAmount: 0,
      totalAmount: 25,
    });
  });

  it('does not treat legacy line discount fields as web invoice discounts', () => {
    const result = calculateInvoiceLine({
      ...validLine,
      quantity: '1',
      rate: '100',
      discount: '100.01',
    });

    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
    expect(result.grossAmount).toBe(100);
    expect(result.discount).toBe(0);
    expect(result.taxableAmount).toBe(100);
    expect(result.vatAmount).toBe(0);
    expect(result.totalAmount).toBe(100);
  });

  it('aggregates line totals, VAT and positive or negative ledger adjustments', () => {
    const result = calculateInvoiceTotals([
      validLine,
      {
        ...validLine,
        productSyncUuid: 'b303f55e-27ef-4427-88c7-c09d41cb6c46',
        name: 'Delivery',
        description: '',
        quantity: '1',
        rate: '50',
        discount: '0',
        vatRate: '0',
      },
    ], [
      { ledgerAccountId: 51, amount: '5', narration: 'Delivery charge' },
      { ledgerAccountId: '52', amount: '-2', narration: 'Courtesy adjustment' },
    ], { enabled: true, taxRate: standardVat, appliesTo: 'items_and_charges' });

    expect(result).toMatchObject({
      valid: true,
      subtotal: 250,
      discountTotal: 0,
      netSubtotal: 250,
      vatBase: 253,
      vatTotal: 18.98,
      adjustmentsTotal: 3,
      grandTotal: 271.98,
    });
  });

  it('keeps zero-rated and exempt tax treatments at zero VAT', () => {
    const result = calculateInvoiceTotals([validLine], [], {
      enabled: true,
      appliesTo: 'items_only',
      taxRate: { ...standardVat, treatment: 'exempt' },
    });

    expect(result).toMatchObject({
      valid: true,
      subtotal: 200,
      vatBase: 200,
      vatTotal: 0,
      grandTotal: 200,
    });
  });
});

describe('invoice voucher type helpers', () => {
  it.each([
    ['SV', 'sales_invoice', 'customer'],
    ['SR-DMG', 'sales_return', 'customer'],
    ['PUR-SRV', 'purchase_invoice', 'vendor'],
    ['PR', 'purchase_return', 'vendor'],
  ] as const)('classifies the %s invoice family', (code, family, partyKind) => {
    expect(classifyInvoiceVoucherType({ code, entry_template: 'invoice' })).toMatchObject({
      isInvoice: true,
      family,
      partyKind,
    });
  });

  it('resolves an arbitrary child code through its parent ID', () => {
    const child: InvoiceVoucherType = {
      id: 99,
      code: 'ONLINE-RETAIL',
      entry_template: 'invoice',
      parent_id: 10,
    };

    expect(classifyInvoiceVoucherType(child, [salesParent, child])).toEqual({
      isInvoice: true,
      family: 'sales_invoice',
      rootCode: 'SV',
      partyKind: 'customer',
    });
  });

  it('uses the invoice template to identify custom types without guessing their party', () => {
    expect(classifyInvoiceVoucherType({ code: 'CUSTOM', entry_template: 'invoice' })).toEqual({
      isInvoice: true,
      family: null,
      rootCode: null,
      partyKind: null,
    });
    expect(classifyInvoiceVoucherType({ code: 'JV', entry_template: 'journal' }).isInvoice).toBe(false);
  });

  it('filters invoice parents and children without including accounting vouchers', () => {
    const journal = { id: 20, code: 'JV', entry_template: 'journal' };
    expect(filterInvoiceVoucherTypes([salesParent, salesChild, journal])).toEqual([
      salesParent,
      salesChild,
    ]);
  });

  it('keeps Sales and Purchase side by side before return and custom types', () => {
    const types: InvoiceVoucherType[] = [
      { id: 4, code: 'PR', entry_template: 'invoice' },
      { id: 5, code: 'CUSTOM', entry_template: 'invoice' },
      { id: 2, code: 'SR', entry_template: 'invoice' },
      { id: 3, code: 'PUR', entry_template: 'invoice' },
      { id: 1, code: 'SV', entry_template: 'invoice' },
    ];

    expect(sortInvoiceVoucherTypesForDisplay(types).map((type) => type.code)).toEqual([
      'SV',
      'PUR',
      'SR',
      'PR',
      'CUSTOM',
    ]);
    expect(types.map((type) => type.code)).toEqual(['PR', 'CUSTOM', 'SR', 'PUR', 'SV']);
  });
});

describe('invoice draft validation and payload', () => {
  it('validates the party, dates and at least one complete line', () => {
    const result = validateInvoiceDraft(validDraft({
      invoiceDate: '2026-02-30',
      dueDate: '2026-02-01',
      partySyncUuid: ' ',
      lines: [{ ...validLine, productSyncUuid: '', quantity: '0' }],
    }));

    expect(result.valid).toBe(false);
    expect(result.issues.map((entry) => entry.code)).toEqual(expect.arrayContaining([
      'invoice_date_invalid',
      'party_required',
      'no_valid_lines',
      'product_required',
      'quantity_non_positive',
    ]));
  });

  it('rejects a valid due date that comes before the invoice date', () => {
    const result = validateInvoiceDraft(validDraft({ dueDate: '2026-08-06' }));
    expect(result.issues).toContainEqual(expect.objectContaining({ code: 'due_date_before_invoice' }));
  });

  it('builds the exact customer invoice sync payload with authoritative aggregates', () => {
    const result = buildInvoiceSyncPayload(validDraft({
      referenceNumber: '  PO-42  ',
      lines: [{ ...validLine, rate: '100.005', discount: '10.005' }],
      additionalLedgerAdjustments: [{
        ledgerAccountId: '51',
        amount: '-4.26',
        narration: '  Rounding adjustment  ',
      }],
    }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Expected a valid invoice payload');
    expect(result.totals).toMatchObject({
      subtotal: 200.02,
      discountTotal: 0,
      netSubtotal: 200.02,
      vatBase: 200.02,
      vatTotal: 15,
      adjustmentsTotal: -4.26,
      grandTotal: 210.76,
    });
    expect(result.payload).toEqual({
      voucher_type_id: 11,
      voucher_type_code: 'SV-TAX',
      voucher_date: '2026-08-07',
      due_date: '2026-08-21',
      reference_number: 'PO-42',
      narration: 'August supply',
      terms_label: 'Terms & Conditions',
      terms_and_conditions: 'Payment is due in 14 days.',
      notes_label: 'Notes',
      notes: 'Thank you.',
      items: [{
        product_sync_uuid: 'b8ebbe80-a235-4bab-947c-93e69c07a1da',
        description: 'Large packaging carton',
        quantity: 2,
        rate: 100.01,
        discount: 0,
        vat_rate: 0,
      }],
      additional_ledger_accounts: [{
        ledger_account_id: 51,
        amount: -4.26,
        narration: 'Rounding adjustment',
      }],
      vat_enabled: true,
      vat_amount: 15,
      vat_applies_to: 'items_only',
      tax_rate_id: 7,
      status: 'draft',
      client_voucher_number: 'MOB-INV-001',
      customer_sync_uuid: '2e92e394-4cec-481a-b448-5c5a576dc166',
    });
    expect('vendor_sync_uuid' in result.payload).toBe(false);
  });

  it('uses vendor_sync_uuid for purchase and purchase-return families', () => {
    const result = buildInvoiceSyncPayload(validDraft({
      voucherType: { id: 21, code: 'PUR-SRV', entry_template: 'invoice' },
      voucherTypes: [],
    }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Expected a valid purchase invoice payload');
    expect(result.payload).toMatchObject({
      voucher_type_id: 21,
      voucher_type_code: 'PUR-SRV',
      vendor_sync_uuid: '2e92e394-4cec-481a-b448-5c5a576dc166',
    });
    expect('customer_sync_uuid' in result.payload).toBe(false);
  });

  it('returns structured issues instead of emitting an invalid payload', () => {
    const result = buildInvoiceSyncPayload(validDraft({
      dueDate: '2026-08-01',
      lines: [{ ...validLine, rate: '-1' }],
    }));

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected invoice validation to fail');
    expect(result.issues.map((entry) => entry.code)).toEqual(expect.arrayContaining([
      'due_date_before_invoice',
      'rate_negative',
      'no_valid_lines',
    ]));
    expect(result.totals.grandTotal).toBeNull();
  });
});
