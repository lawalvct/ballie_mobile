import type { LocalSyncStatus } from '@/database/repository';
import {
  buildOfflineInvoiceDocument,
  escapeInvoiceHtml,
  isSafeInvoiceLogoDataUri,
  renderOfflineInvoiceHtml,
  safeInvoicePdfFilename,
  type InvoiceOfflineDraftPayload,
  type InvoiceOfflineRecord,
} from '@/features/documents/invoice-offline-document';

const line = {
  productSyncUuid: 'product-1',
  name: 'Packaging carton',
  description: 'Heavy-duty carton',
  quantity: '2',
  rate: '100',
  discount: '0',
  vatRate: '0',
};

function savedRecord(
  syncStatus: LocalSyncStatus = 'pending',
  data: Record<string, unknown> = {},
): InvoiceOfflineRecord {
  return {
    syncUuid: '4b13d21a-6902-4ae2-a2e1-53ae86e95687',
    syncStatus,
    updatedAt: '2026-08-07T18:00:00.000Z',
    data: {
      client_voucher_number: 'MOB-INV-001',
      voucher_type_name: 'Sales invoice',
      voucher_date: '2026-08-07',
      due_date: '2026-08-21',
      party_name: 'ABC Stores Ltd.',
      status: 'posted',
      vat_enabled: true,
      vat_applies_to: 'items_and_charges',
      tax_rate_id: 7,
      tax_rate_name: 'VAT 7.5%',
      tax_rate: 7.5,
      tax_treatment: 'standard',
      items: [
        {
          product_sync_uuid: line.productSyncUuid,
          name: line.name,
          description: line.description,
          quantity: line.quantity,
          rate: line.rate,
          discount: line.discount,
          vat_rate: line.vatRate,
        },
      ],
      additional_ledger_accounts: [
        {
          ledger_account_id: 9,
          account_name: 'Delivery',
          amount: 5,
          narration: 'Local delivery',
        },
      ],
      ...data,
    },
  };
}

describe('offline invoice document normalization', () => {
  it('calculates a pending saved invoice and always marks it as provisional', () => {
    const document = buildOfflineInvoiceDocument(
      {
        kind: 'record',
        record: savedRecord('pending', { voucher_number: 'INV-0099', total_amount: 300 }),
      },
      {
        companyName: 'Sure Packaging Industries Limited',
        currencySymbol: '₦',
      },
    );

    expect(document).toMatchObject({
      sourceKind: 'record',
      syncStatus: 'pending',
      isProvisional: true,
      number: 'MOB-INV-001',
      partyName: 'ABC Stores Ltd.',
      partyLabel: 'Bill to',
      status: 'POSTING REQUESTED',
      authoritativeTotal: 300,
      hasTotalMismatch: true,
    });
    expect(document.totals).toMatchObject({
      valid: true,
      subtotal: 200,
      discountTotal: 0,
      netSubtotal: 200,
      vatBase: 205,
      vatTotal: 15.38,
      adjustmentsTotal: 5,
      grandTotal: 220.38,
    });

    const html = renderOfflineInvoiceHtml(document);
    expect(html).toContain('@page { size: A4;');
    expect(html).toContain('data-invoice-copy="provisional"');
    expect(html).toContain('<strong>PROVISIONAL</strong>');
    expect(html).toContain('PENDING SYNC');
    expect(html).toContain('PROVISIONAL · PENDING SYNC');
    expect(html).not.toContain('SYNC NEEDS ATTENTION');
    expect(html).toContain('MOB-INV-001');
    expect(html).not.toContain('INV-0099');
    expect(html).toContain('<p>POSTING REQUESTED</p>');
    expect(html).not.toContain('<p>POSTED</p>');
    expect(html).toContain('₦200.00');
    expect(html).toContain('₦15.38');
    expect(html).toContain('₦220.38');
  });

  it('normalizes an unfinished composer draft without database metadata', () => {
    const draft: InvoiceOfflineDraftPayload = {
      voucherTypeId: '11',
      voucherTypeName: 'Purchase invoice',
      invoiceDate: '2026-08-07',
      dueDate: '2026-09-07',
      partySyncUuid: 'vendor-1',
      partyKind: 'vendor',
      partyName: 'Reliable Supplies',
      partyEmail: 'sales@reliable.test',
      partyPhone: '+234 800 000 0000',
      partyAddress: '14 Supplier Road',
      provisionalNumber: 'MOB-DRAFT-4',
      referenceNumber: 'PO-18',
      narration: 'Warehouse restock',
      termsAndConditions: 'Pay within 30 days.',
      notes: 'Thank you.',
      lines: [line],
      adjustments: [
        {
          key: 'adjustment-1',
          ledgerAccountId: '9',
          accountName: 'Delivery',
          amount: '5',
          narration: 'Local delivery',
        },
      ],
      vatEnabled: true,
      vatAppliesTo: 'items_and_charges',
      taxRate: {
        id: 7,
        code: 'VAT-STD',
        name: 'VAT 7.5%',
        rate: 7.5,
        treatment: 'standard',
      },
    };

    const document = buildOfflineInvoiceDocument(
      { kind: 'draft', draft },
      {
        companyName: 'Sure Packaging',
      },
    );

    expect(document).toMatchObject({
      sourceKind: 'draft',
      syncStatus: 'draft',
      isProvisional: true,
      number: 'MOB-DRAFT-4',
      invoiceTypeName: 'Purchase invoice',
      partyName: 'Reliable Supplies',
      partyLabel: 'Bill from',
      status: 'DRAFT',
      referenceNumber: 'PO-18',
    });
    expect(document.totals.grandTotal).toBe(220.38);
    const html = renderOfflineInvoiceHtml(document);
    expect(html).toContain('<strong>UNFINISHED DRAFT</strong>');
    expect(html).toContain('<span>NOT SUBMITTED</span>');
    expect(html).toContain('<h3>Bill from</h3>');
    expect(html).toContain('sales@reliable.test');
    expect(html).toContain('+234 800 000 0000');
    expect(html).toContain('14 Supplier Road');
    expect(html).toContain('<p>DRAFT</p>');
    expect(html).toContain('UNFINISHED DRAFT · NOT SUBMITTED');
    expect(html).not.toContain('PENDING SYNC');
    expect(html).not.toContain('SYNC NEEDS ATTENTION');
  });

  it('hydrates a synced invoice from server metadata and removes automatic VAT adjustments', () => {
    const record = savedRecord('synced', {
      voucher_number: 'INV-0042',
      official_voucher_number: 'INV-0042',
      party_name: undefined,
      items: undefined,
      additional_ledger_accounts: undefined,
      meta_data: {
        inventory_items: [
          {
            product_sync_uuid: 'product-1',
            product_name: 'Packaging carton',
            description: 'Heavy-duty carton',
            quantity: 2,
            rate: 100,
            discount_amount: 0,
            tax_percentage: 0,
          },
        ],
        additional_ledger_accounts: [
          {
            ledger_account_id: 31,
            amount: 15.38,
            narration: 'VAT @ 7.5% (VAT 7.5%; items + charges/discounts)',
          },
          {
            ledger_account_id: 9,
            account_name: 'Delivery',
            amount: 5,
            narration: 'Local delivery',
          },
        ],
        mobile_party: { display_name: 'Metadata Customer' },
        invoice_custom_fields: {
          terms_label: 'Payment terms',
          terms_and_conditions: 'Pay promptly.',
          notes_label: 'Customer note',
          notes: 'Packed carefully.',
        },
      },
    });

    const document = buildOfflineInvoiceDocument(
      { kind: 'record', record },
      {
        companyName: 'Sure Packaging',
      },
    );

    expect(document).toMatchObject({
      isProvisional: false,
      number: 'INV-0042',
      partyName: 'Metadata Customer',
      termsLabel: 'Payment terms',
      termsAndConditions: 'Pay promptly.',
      notesLabel: 'Customer note',
      notes: 'Packed carefully.',
    });
    expect(document.adjustments).toHaveLength(1);
    expect(document.totals.adjustmentsTotal).toBe(5);
    expect(document.totals.grandTotal).toBe(220.38);

    const html = renderOfflineInvoiceHtml(document);
    expect(html).toContain('data-invoice-copy="local"');
    expect(html).toContain('<div class="local-copy-label">LOCAL COPY</div>');
    expect(html).toContain('<footer class="footer">LOCAL COPY</footer>');
    expect(html).not.toContain('PENDING SYNC');
    expect(html).not.toContain('SYNC NEEDS ATTENTION');
    expect(html).not.toContain('<section class="copy-notice"');
  });

  it('prefers a complete synced v1 snapshot over stale local invoice fields', () => {
    const record = savedRecord('synced', {
      voucher_number: '999',
      voucher_type_name: 'Stale sales type',
      party_name: 'Stale Customer',
      terms_and_conditions: 'Stale terms',
      notes: 'Stale notes',
      total_amount: 999,
      items: [
        {
          product_sync_uuid: 'stale-product',
          name: 'Stale item',
          quantity: 1,
          rate: 999,
          discount: 0,
          vat_rate: 0,
        },
      ],
      invoice_snapshot: {
        version: 1,
        official_number: { raw: '42', prefix: '' },
        voucher_type: { name: 'Purchase invoice', code: 'PUR', prefix: 'INV-' },
        party: {
          type: 'vendor',
          display_name: 'Snapshot Supplier',
          email: 'billing@supplier.test',
          phone: '+234 811 111 1111',
          address: '22 Snapshot Avenue',
        },
        items: [
          {
            product_sync_uuid: 'snapshot-product',
            name: 'Snapshot carton',
            description: 'Server-authoritative line',
            quantity: 2,
            rate: 100,
            gross_amount: 200,
            discount_amount: 10,
            amount: 190,
            vat_rate: 7.5,
            vat_amount: 14.25,
            total: 204.25,
          },
        ],
        additional_ledger_adjustments: [
          {
            ledger_account_id: 9,
            name: 'Delivery',
            amount: 5,
            narration: 'Local delivery',
          },
        ],
        totals: {
          gross_items: 200,
          discount: 10,
          items_subtotal: 190,
          vat: 14.25,
          additional_ledger: 5,
          grand_total: 209.25,
        },
        terms_label: 'Snapshot terms',
        terms_and_conditions: 'Snapshot payment terms.',
        notes_label: 'Snapshot note',
        notes: 'Snapshot notes win.',
      },
    });

    const document = buildOfflineInvoiceDocument(
      { kind: 'record', record },
      { companyName: 'Sure Packaging' },
    );

    expect(document).toMatchObject({
      number: 'INV-0042',
      invoiceTypeName: 'Purchase invoice',
      partyName: 'Snapshot Supplier',
      partyLabel: 'Bill from',
      partyEmail: 'billing@supplier.test',
      partyPhone: '+234 811 111 1111',
      partyAddress: '22 Snapshot Avenue',
      status: 'POSTED',
      termsLabel: 'Snapshot terms',
      termsAndConditions: 'Snapshot payment terms.',
      notesLabel: 'Snapshot note',
      notes: 'Snapshot notes win.',
      authoritativeTotal: 209.25,
      hasTotalMismatch: false,
    });
    expect(document.lines[0]).toMatchObject({ name: 'Snapshot carton', total: 204.25 });
    expect(document.totals).toMatchObject({
      subtotal: 200,
      discountTotal: 10,
      netSubtotal: 190,
      vatTotal: 14.25,
      adjustmentsTotal: 5,
      grandTotal: 209.25,
    });
    const html = renderOfflineInvoiceHtml(document);
    expect(html).toContain('<h3>Bill from</h3>');
    expect(html).toContain('billing@supplier.test');
    expect(html).toContain('Snapshot payment terms.');
    expect(html).not.toContain('Stale Customer');
    expect(html).not.toContain('Stale item');
    expect(html).not.toContain('Stale terms');
  });

  it('does not fall back to stale contacts when a v1 snapshot contact is blank', () => {
    const document = buildOfflineInvoiceDocument(
      {
        kind: 'record',
        record: savedRecord('synced', {
          party_name: 'Stale Customer',
          party_email: 'private@stale.test',
          party_phone: '08000000000',
          party_address: 'Stale address',
          email: 'legacy@stale.test',
          phone: '07000000000',
          address: 'Legacy address',
          meta_data: {
            mobile_party: {
              display_name: 'Legacy metadata party',
              email: 'metadata@stale.test',
              phone: '06000000000',
              address: 'Metadata address',
            },
          },
          invoice_snapshot: {
            version: 1,
            voucher_type: { name: 'Sales invoice', code: 'SV' },
            party: {
              type: 'customer',
              display_name: 'Current Customer',
              email: null,
              phone: '',
              address: null,
            },
            items: [],
            additional_ledger_adjustments: [],
            totals: { grand_total: 0 },
          },
        }),
      },
      { companyName: 'Sure Packaging' },
    );

    expect(document).toMatchObject({
      partyName: 'Current Customer',
      partyEmail: '',
      partyPhone: '',
      partyAddress: '',
    });
    const html = renderOfflineInvoiceHtml(document);
    expect(html).not.toContain('private@stale.test');
    expect(html).not.toContain('legacy@stale.test');
    expect(html).not.toContain('metadata@stale.test');
    expect(html).not.toContain('Stale address');
  });

  it('does not expose legacy party identity or contacts when v1 party is null', () => {
    const document = buildOfflineInvoiceDocument(
      {
        kind: 'record',
        record: savedRecord('synced', {
          party_type: 'customer',
          party_name: 'Private Legacy Customer',
          party_email: 'private@legacy.test',
          party_phone: '08000000000',
          party_address: 'Private legacy address',
          terms_and_conditions: 'Private legacy terms',
          notes: 'Private legacy notes',
          meta_data: {
            mobile_party: {
              type: 'customer',
              display_name: 'Private Metadata Customer',
              email: 'metadata@legacy.test',
            },
            invoice_custom_fields: {
              terms_and_conditions: 'Private metadata terms',
              notes: 'Private metadata notes',
            },
          },
          invoice_snapshot: {
            version: 1,
            voucher_type: { name: 'Purchase invoice', code: 'PUR' },
            party: null,
            items: [],
            additional_ledger_adjustments: [],
            totals: { grand_total: 0 },
            terms_and_conditions: null,
            notes: null,
          },
        }),
      },
      { companyName: 'Sure Packaging' },
    );

    expect(document).toMatchObject({
      partyName: 'Party not selected',
      partyEmail: '',
      partyPhone: '',
      partyAddress: '',
      partyLabel: 'Bill from',
      termsAndConditions: '',
      notes: '',
    });
    const html = renderOfflineInvoiceHtml(document);
    expect(html).toContain('Party not selected');
    expect(html).not.toContain('Private Legacy Customer');
    expect(html).not.toContain('Private Metadata Customer');
    expect(html).not.toContain('private@legacy.test');
    expect(html).not.toContain('metadata@legacy.test');
    expect(html).not.toContain('Private legacy address');
    expect(html).not.toContain('Private legacy terms');
    expect(html).not.toContain('Private legacy notes');
    expect(html).not.toContain('Private metadata terms');
    expect(html).not.toContain('Private metadata notes');
  });

  it.each(['failed', 'conflict'] as const)(
    'marks a %s invoice as provisional and needing sync attention',
    (syncStatus) => {
      const document = buildOfflineInvoiceDocument(
        { kind: 'record', record: savedRecord(syncStatus) },
        { companyName: 'Sure Packaging' },
      );

      const html = renderOfflineInvoiceHtml(document);
      expect(html).toContain('<strong>PROVISIONAL</strong>');
      expect(html).toContain('<span>SYNC NEEDS ATTENTION</span>');
      expect(html).toContain('PROVISIONAL · SYNC NEEDS ATTENTION');
      expect(html).not.toContain('PENDING SYNC');
      expect(html).not.toContain('UNFINISHED DRAFT');
      expect(html).not.toContain('<div class="local-copy-label">LOCAL COPY</div>');
    },
  );
});

describe('offline invoice HTML safety', () => {
  it('uses print-engine-safe tables for details and totals and stacked copy blocks', () => {
    const document = buildOfflineInvoiceDocument(
      {
        kind: 'record',
        record: savedRecord('pending', {
          narration: 'Deliver to the loading bay.',
          terms_and_conditions: 'Payment is due within 14 days.',
          notes: 'Thank you for your business.',
        }),
      },
      { companyName: 'Sure Packaging' },
    );

    const html = renderOfflineInvoiceHtml(document);
    expect(html).toContain('<table class="details-table" role="presentation">');
    expect(html).toContain('<td class="details-cell details-party">');
    expect(html).toContain('<td class="details-cell details-meta">');
    expect(html).toContain('<table class="summary-table" role="presentation">');
    expect(html).toContain('<td class="summary-label">Invoice total</td>');
    expect(html).toContain('<td class="summary-value">₦220.38</td>');
    expect(html).toContain('<div class="copy-sections">');
    expect(html).toContain('<table class="lines"><tbody><tr class="line-head"><td>#</td>');
    expect(html).toContain(
      '.adjustments { margin-top: 18px; break-inside: avoid; page-break-inside: avoid; }',
    );
    expect(html).toContain(
      '<tr class="adjustment-title"><td colspan="2">Additional charges / discounts</td></tr>',
    );
    expect(html).toContain('page-break-inside: avoid;');
    expect(html).not.toContain('display: grid');
    expect(html).not.toContain('.sheet { min-height: 273mm; display: flex;');
    expect(html).not.toContain('margin-top: auto');
    expect(html).not.toContain('.lines thead { display: table-header-group; }');
    expect(html).not.toContain('<thead>');
    expect(html).not.toContain('<th>');
    expect(html).not.toContain('class="summary-row"');
    expect(html).not.toContain('class="copy-grid"');
  });

  it('escapes every dynamic text field and rejects executable or remote logos', () => {
    const attack = `<script>alert("x")</script> & 'quoted'`;
    const document = buildOfflineInvoiceDocument(
      {
        kind: 'record',
        record: savedRecord('failed', {
          client_voucher_number: attack,
          voucher_type_name: attack,
          party_name: attack,
          party_email: attack,
          party_phone: attack,
          party_address: attack,
          reference_number: attack,
          narration: attack,
          terms_and_conditions: attack,
          notes: attack,
          items: [
            {
              product_sync_uuid: 'product-1',
              name: attack,
              description: attack,
              quantity: 1,
              rate: 10,
              discount: 0,
              vat_rate: 0,
            },
          ],
        }),
      },
      {
        companyName: attack,
        currencySymbol: '<b>$</b>',
        companyLogoDataUri: 'https://example.test/logo.png" onerror="alert(1)',
      },
    );

    expect(document.companyLogoDataUri).toBeNull();
    const html = renderOfflineInvoiceHtml(document);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>$</b>');
    expect(html).not.toContain('https://example.test/logo.png');
    expect(html).toContain(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;quoted&#39;',
    );
    expect(document).toMatchObject({
      partyEmail: attack,
      partyPhone: attack,
      partyAddress: attack,
    });
    expect(html).toContain('&lt;b&gt;$&lt;/b&gt;10.00');
  });

  it('accepts only base64 raster image data and escapes primitive HTML values', () => {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';

    expect(isSafeInvoiceLogoDataUri(png)).toBe(true);
    expect(isSafeInvoiceLogoDataUri('data:image/jpeg;base64,AA==')).toBe(true);
    expect(isSafeInvoiceLogoDataUri('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isSafeInvoiceLogoDataUri('file:///logo.png')).toBe(false);
    expect(escapeInvoiceHtml(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;');

    const document = buildOfflineInvoiceDocument(
      {
        kind: 'record',
        record: savedRecord('synced', { voucher_number: 'INV-1' }),
      },
      { companyName: 'Sure Packaging', companyLogoDataUri: png },
    );
    expect(renderOfflineInvoiceHtml(document)).toContain(`src="${png}"`);
  });

  it('omits empty optional sections and never prints non-finite amounts', () => {
    const document = buildOfflineInvoiceDocument(
      {
        kind: 'draft',
        draft: {
          provisionalNumber: 'MOB-EMPTY',
          invoiceDate: '2026-08-07',
          partyName: 'Customer',
          lines: [
            {
              productSyncUuid: 'product-1',
              name: 'Invalid line',
              description: '',
              quantity: 'NaN',
              rate: 'Infinity',
              discount: '0',
              vatRate: '0',
            },
          ],
        },
      },
      { companyName: 'Sure Packaging' },
    );

    const html = renderOfflineInvoiceHtml(document);
    expect(html).not.toContain('Due date');
    expect(html).not.toContain('Reference</span>');
    expect(html).not.toContain('<h3>Narration</h3>');
    expect(html).not.toContain('<h3>Terms &amp; Conditions</h3>');
    expect(html).not.toContain('<h3>Notes</h3>');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('Infinity');
    expect(html).not.toMatch(/[—–‑‐−]/u);
  });

  it('creates an ASCII-only filename without traversal characters', () => {
    const document = buildOfflineInvoiceDocument(
      {
        kind: 'draft',
        draft: {
          provisionalNumber: '../../INV 00/é?<script>',
          invoiceDate: '2026-08-07',
        },
      },
      { companyName: 'Sure Packaging' },
    );

    const filename = safeInvoicePdfFilename(document);
    expect(filename).toBe('ballie-invoice-INV-00-e-script-provisional.pdf');
    expect(filename).toMatch(/^[a-zA-Z0-9.-]+\.pdf$/);
    expect(filename).not.toContain('..');
    expect(filename).not.toContain('/');
  });
});
