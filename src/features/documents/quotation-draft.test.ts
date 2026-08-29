import {
  buildQuotationSyncPayload,
  validateQuotationDraft,
  type QuotationDraftInput,
  type QuotationDraftLine,
} from '@/features/documents/quotation-draft';

const CUSTOMER_UUID = '11111111-1111-4111-8111-111111111111';
const VENDOR_UUID = '22222222-2222-4222-8222-222222222222';
const PRODUCT_UUID = '33333333-3333-4333-8333-333333333333';

const validLine: QuotationDraftLine = {
  productSyncUuid: PRODUCT_UUID,
  description: 'Monthly support',
  quantity: '2',
  rate: '2500.505',
  discount: '100.129',
  tax: '7.5',
  isTaxInclusive: true,
};

function validDraft(overrides: Partial<QuotationDraftInput> = {}): QuotationDraftInput {
  return {
    quotationDate: '2026-08-28',
    expiryDate: '2026-09-28',
    customerSyncUuid: CUSTOMER_UUID,
    referenceNumber: ' REF-10 ',
    subject: ' Annual service ',
    documentTitle: ' Service quotation ',
    termsAndConditions: ' Payment within 14 days. ',
    notes: ' Thank you. ',
    vatEnabled: true,
    vatAppliesTo: 'items',
    lines: [validLine],
    provisionalNumber: ' MOB-QT-10 ',
    ...overrides,
  };
}

describe('quotation draft validation', () => {
  it('requires exactly one customer or vendor', () => {
    const missing = validateQuotationDraft(
      validDraft({ customerSyncUuid: null, vendorSyncUuid: null }),
    );
    const conflicting = validateQuotationDraft(
      validDraft({ customerSyncUuid: CUSTOMER_UUID, vendorSyncUuid: VENDOR_UUID }),
    );

    expect(missing.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'party_required', path: 'party' })]),
    );
    expect(conflicting.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'party_conflict', path: 'party' })]),
    );
  });

  it('rejects malformed party and product sync identifiers', () => {
    const result = validateQuotationDraft(
      validDraft({
        customerSyncUuid: 'customer-10',
        lines: [{ ...validLine, productSyncUuid: 'product-10' }],
      }),
    );

    expect(result.issues.map(({ code }) => code)).toEqual(
      expect.arrayContaining(['customer_sync_uuid_invalid', 'product_sync_uuid_invalid']),
    );
  });

  it('requires real dates and prevents expiry before the quotation date', () => {
    expect(validateQuotationDraft(validDraft({ quotationDate: '2026-02-30' })).issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'quotation_date_invalid' })]),
    );
    expect(validateQuotationDraft(validDraft({ expiryDate: '2026-08-27' })).issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'expiry_date_before_quotation' })]),
    );
  });

  it('requires at least one valid product line and validates every number', () => {
    const empty = validateQuotationDraft(validDraft({ lines: [] }));
    const invalid = validateQuotationDraft(
      validDraft({
        lines: [
          {
            productSyncUuid: '',
            quantity: '0',
            rate: '-1',
            discount: 'abc',
            tax: '-2',
          },
        ],
      }),
    );

    expect(empty.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'lines_required' })]),
    );
    expect(invalid.issues.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        'product_required',
        'quantity_non_positive',
        'rate_negative',
        'discount_invalid',
        'tax_negative',
      ]),
    );
  });
});

describe('quotation sync payload', () => {
  it('builds the backend contract for a customer quotation', () => {
    const result = buildQuotationSyncPayload(validDraft());
    if (!result.ok) throw new Error('Expected a valid quotation payload.');

    expect(result.payload).toEqual({
      quotation_date: '2026-08-28',
      expiry_date: '2026-09-28',
      customer_sync_uuid: CUSTOMER_UUID,
      reference_number: 'REF-10',
      subject: 'Annual service',
      document_title: 'Service quotation',
      terms_and_conditions: 'Payment within 14 days.',
      notes: 'Thank you.',
      vat_enabled: true,
      vat_applies_to: 'items',
      items: [
        {
          product_sync_uuid: PRODUCT_UUID,
          description: 'Monthly support',
          quantity: 2,
          rate: 2500.51,
          discount: 100.13,
          tax: 7.5,
          is_tax_inclusive: true,
        },
      ],
      client_quotation_number: 'MOB-QT-10',
    });
    expect(result.payload).not.toHaveProperty('vendor_sync_uuid');
  });

  it('builds a vendor quotation with safe optional defaults', () => {
    const result = buildQuotationSyncPayload(
      validDraft({
        customerSyncUuid: null,
        vendorSyncUuid: VENDOR_UUID,
        expiryDate: null,
        referenceNumber: ' ',
        subject: null,
        documentTitle: null,
        termsAndConditions: null,
        notes: null,
        vatEnabled: false,
        vatAppliesTo: undefined,
        provisionalNumber: null,
        lines: [
          {
            productSyncUuid: PRODUCT_UUID,
            quantity: 1,
            rate: 0,
          },
        ],
      }),
    );
    if (!result.ok) throw new Error('Expected a valid quotation payload.');

    expect(result.payload).toMatchObject({
      vendor_sync_uuid: VENDOR_UUID,
      expiry_date: null,
      reference_number: null,
      subject: null,
      document_title: null,
      terms_and_conditions: null,
      notes: null,
      vat_enabled: false,
      vat_applies_to: 'items',
      client_quotation_number: null,
      items: [
        expect.objectContaining({
          quantity: 1,
          rate: 0,
          discount: 0,
          tax: 0,
          is_tax_inclusive: false,
        }),
      ],
    });
    expect(result.payload).not.toHaveProperty('customer_sync_uuid');
  });

  it('never emits posting, accounting, voucher, or inventory fields', () => {
    const result = buildQuotationSyncPayload(validDraft());
    if (!result.ok) throw new Error('Expected a valid quotation payload.');

    const serialized = JSON.stringify(result.payload);
    const forbiddenKeys = [
      'status',
      'posted_at',
      'posting_status',
      'voucher_type_id',
      'voucher_type_code',
      'voucher_date',
      'customer_ledger_id',
      'ledger_account_id',
      'additional_ledger_accounts',
      'stock_location_id',
      'inventory_items',
      'affect_inventory',
      'affect_accounting',
    ];

    forbiddenKeys.forEach((key) => {
      expect(result.payload).not.toHaveProperty(key);
      expect(serialized).not.toContain(`\"${key}\"`);
    });
  });
});
