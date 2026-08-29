import {
  invoiceMetadata,
  mergePulledRecord,
  mergePushAcknowledgement,
  pushError,
  searchTextFor,
} from '@/sync/reconciliation';

describe('sync reconciliation', () => {
  it('merges an official voucher acknowledgement without losing local lines or party', () => {
    const items = [
      {
        product_sync_uuid: 'product-1',
        description: 'Packaging carton',
        quantity: 2,
        rate: 12500,
      },
    ];
    const local = {
      client_voucher_number: 'MOB-INV-001',
      status: 'draft',
      customer_sync_uuid: 'customer-1',
      party_name: 'ABC Stores Ltd.',
      items,
    };

    const merged = mergePushAcknowledgement('vouchers', local, {
      server_id: 81,
      server_version: 2,
      official_voucher_number: 'INV-0018',
      status: 'posted',
      total_amount: 25000,
    });

    expect(merged).toMatchObject({
      client_voucher_number: 'MOB-INV-001',
      voucher_number: 'INV-0018',
      official_voucher_number: 'INV-0018',
      status: 'posted',
      total_amount: 25000,
      customer_sync_uuid: 'customer-1',
      party_name: 'ABC Stores Ltd.',
    });
    expect(merged.items).toBe(items);
  });

  it('keeps physical count lines and applies the official voucher number after sync', () => {
    const items = [{ product_sync_uuid: 'product-1', physical_quantity: 18 }];
    const merged = mergePushAcknowledgement(
      'physical_stock_vouchers',
      { client_count_number: 'COUNT-LOCAL', items },
      {
        official_voucher_number: 'PSV/2026/08/004',
        status: 'draft',
        changed_since_capture_count: 1,
      },
    );

    expect(merged).toMatchObject({
      client_count_number: 'COUNT-LOCAL',
      voucher_number: 'PSV/2026/08/004',
      official_voucher_number: 'PSV/2026/08/004',
      status: 'draft',
      changed_since_capture_count: 1,
    });
    expect(merged.items).toBe(items);
  });

  it('merges a sparse voucher pull over existing invoice detail', () => {
    const items = [{ product_sync_uuid: 'product-1', quantity: 1, rate: 5000 }];
    const existing = {
      customer_sync_uuid: 'customer-1',
      party_name: 'Mira Foods',
      terms_and_conditions: 'Payment due in 14 days.',
      items,
      status: 'draft',
    };
    const incoming = {
      id: 91,
      sync_uuid: 'invoice-1',
      voucher_number: 'INV-0021',
      status: 'posted',
      total_amount: 5000,
      server_version: 3,
    };

    const merged = mergePulledRecord('vouchers', incoming, existing);

    expect(merged).toMatchObject({
      id: 91,
      sync_uuid: 'invoice-1',
      voucher_number: 'INV-0021',
      status: 'posted',
      total_amount: 5000,
      customer_sync_uuid: 'customer-1',
      party_name: 'Mira Foods',
      terms_and_conditions: 'Payment due in 14 days.',
    });
    expect(merged.items).toBe(items);
  });

  it('hydrates voucher lines and party display data from meta_data', () => {
    const inventoryItems = [
      {
        product_sync_uuid: 'product-2',
        description: 'Delivery service',
        quantity: 1,
        rate: 25000,
      },
    ];
    const incoming = {
      sync_uuid: 'invoice-2',
      voucher_number: 'PUR-0010',
      meta_data: {
        inventory_items: inventoryItems,
        mobile_party: {
          type: 'vendor',
          sync_uuid: 'vendor-4',
          display_name: 'Reliable Supplies Ltd.',
        },
      },
    };

    expect(invoiceMetadata(incoming)).toBe(incoming.meta_data);
    expect(mergePulledRecord('vouchers', incoming, null)).toMatchObject({
      items: inventoryItems,
      party_type: 'vendor',
      vendor_sync_uuid: 'vendor-4',
      party_name: 'Reliable Supplies Ltd.',
    });
    expect(invoiceMetadata({ meta_data: [] })).toBeNull();
  });

  it('replaces stale local invoice details with an authoritative server snapshot', () => {
    const serverItems = [
      {
        product_sync_uuid: 'product-server',
        description: 'Server-corrected line',
        quantity: 2,
        rate: 7500,
      },
    ];
    const serverAdjustments = [
      {
        ledger_account_id: 44,
        amount: 1125,
        narration: 'VAT @ line rates',
      },
    ];
    const existing = {
      items: [{ product_sync_uuid: 'product-stale', quantity: 1, rate: 100 }],
      additional_ledger_accounts: [{ ledger_account_id: 9, amount: 20 }],
      customer_sync_uuid: 'customer-stale',
      party_name: 'Old customer name',
    };
    const incoming = {
      sync_uuid: 'invoice-authoritative',
      meta_data: {
        inventory_items: serverItems,
        additional_ledger_accounts: serverAdjustments,
        mobile_party: {
          type: 'customer',
          sync_uuid: 'customer-current',
          display_name: 'Current Customer Ltd.',
        },
      },
    };

    const merged = mergePulledRecord('vouchers', incoming, existing);

    expect(merged.items).toBe(serverItems);
    expect(merged.additional_ledger_accounts).toBe(serverAdjustments);
    expect(merged).toMatchObject({
      party_type: 'customer',
      customer_sync_uuid: 'customer-current',
      party_name: 'Current Customer Ltd.',
    });
  });

  it('preserves locally captured invoice details when the pull has no snapshot', () => {
    const localItems = [{ product_sync_uuid: 'product-local', quantity: 3, rate: 2500 }];
    const localAdjustments = [{ ledger_account_id: 8, amount: -100 }];
    const existing = {
      items: localItems,
      additional_ledger_accounts: localAdjustments,
      customer_sync_uuid: 'customer-local',
      party_name: 'Offline Customer',
    };

    const merged = mergePulledRecord(
      'vouchers',
      {
        sync_uuid: 'invoice-sparse',
        voucher_number: 'INV-0030',
        meta_data: { invoice_custom_fields: { notes: 'Server note' } },
      },
      existing,
    );

    expect(merged.items).toBe(localItems);
    expect(merged.additional_ledger_accounts).toBe(localAdjustments);
    expect(merged).toMatchObject({
      customer_sync_uuid: 'customer-local',
      party_name: 'Offline Customer',
      voucher_number: 'INV-0030',
    });
  });

  it('projects a v1 server invoice snapshot over stale compatible fields', () => {
    const snapshot = {
      version: 1,
      official_number: { raw: '0042', prefix: 'INV-', display: 'INV-0042' },
      voucher_type: {
        id: 17,
        sync_uuid: 'voucher-type-17',
        name: 'Sales invoice',
        code: 'SV',
        prefix: 'INV-',
        abbreviation: 'SI',
      },
      party: {
        type: 'customer',
        id: 31,
        sync_uuid: 'customer-current',
        ledger_account_id: 84,
        display_name: 'Current Customer Ltd.',
        email: 'accounts@example.com',
        phone: '08010000000',
        address: 'Lagos, Nigeria',
      },
      items: [
        {
          item_type: 'product',
          product_id: 9,
          product_sync_uuid: 'product-9',
          name: 'Packaging carton',
          description: 'Large carton',
          unit: 'Pcs',
          quantity: 2,
          rate: 7500,
          gross_amount: 15000,
          discount_amount: 500,
          amount: 14500,
          vat_rate: 7.5,
          vat_amount: 1087.5,
          is_tax_inclusive: false,
          total: 15587.5,
        },
      ],
      additional_ledger_adjustments: [
        {
          ledger_account_id: 44,
          ledger_account_sync_uuid: 'ledger-44',
          name: 'Delivery charge',
          code: 'DELIVERY',
          amount: 1000,
          narration: 'Same-day delivery',
        },
      ],
      totals: {
        gross_items: 15000,
        discount: 500,
        items_subtotal: 14500,
        vat: 1087.5,
        additional_ledger: 1000,
        grand_total: 16587.5,
      },
      terms_label: 'Payment terms',
      terms_and_conditions: 'Payment due in 14 days.',
      notes_label: 'Delivery note',
      notes: 'Handle cartons carefully.',
    };
    const incoming = {
      sync_uuid: 'invoice-snapshot-1',
      voucher_number: '0042',
      invoice_snapshot: snapshot,
    };
    const existing = {
      items: [{ name: 'Stale line' }],
      additional_ledger_accounts: [{ name: 'Stale adjustment', amount: 1 }],
      voucher_type_name: 'Old type',
      voucher_type_code: 'OLD',
      vendor_sync_uuid: 'vendor-stale',
      party_name: 'Old party',
      total_amount: 1,
      terms_and_conditions: 'Old terms',
      notes: 'Old notes',
    };

    const merged = mergePulledRecord('vouchers', incoming, existing);

    expect(merged.invoice_snapshot).toBe(snapshot);
    expect(merged.items).toBe(snapshot.items);
    expect(merged.additional_ledger_accounts).toEqual([
      {
        ...snapshot.additional_ledger_adjustments[0],
        account_name: 'Delivery charge',
      },
    ]);
    expect(merged).toMatchObject({
      voucher_number: 'INV-0042',
      official_voucher_number: 'INV-0042',
      voucher_type_id: 17,
      voucher_type_sync_uuid: 'voucher-type-17',
      voucher_type_name: 'Sales invoice',
      voucher_type_code: 'SV',
      voucher_type_prefix: 'INV-',
      party_type: 'customer',
      customer_sync_uuid: 'customer-current',
      party_name: 'Current Customer Ltd.',
      subtotal_amount: 14500,
      discount_amount: 500,
      vat_amount: 1087.5,
      additional_ledger_amount: 1000,
      total_amount: 16587.5,
      terms_label: 'Payment terms',
      terms_and_conditions: 'Payment due in 14 days.',
      notes_label: 'Delivery note',
      notes: 'Handle cartons carefully.',
    });
    expect(merged).not.toHaveProperty('vendor_sync_uuid');
  });

  it('projects blank authoritative party contacts without retaining stale flat values', () => {
    const merged = mergePulledRecord(
      'vouchers',
      {
        sync_uuid: 'invoice-blank-contact',
        invoice_snapshot: {
          version: 1,
          party: {
            type: 'vendor',
            id: 52,
            sync_uuid: 'vendor-current',
            ledger_account_id: 91,
            display_name: 'Current Supplier',
            email: null,
            phone: '',
            address: null,
          },
        },
      },
      {
        party_id: 1,
        party_sync_uuid: 'customer-stale',
        party_ledger_account_id: 2,
        party_name: 'Stale Customer',
        party_email: 'private@stale.test',
        party_phone: '08000000000',
        party_address: 'Stale address',
        customer_id: 1,
        customer_sync_uuid: 'customer-stale',
        email: 'legacy@stale.test',
        phone: '07000000000',
        address: 'Legacy address',
      },
    );

    expect(merged).toMatchObject({
      party_type: 'vendor',
      party_id: 52,
      party_sync_uuid: 'vendor-current',
      party_ledger_account_id: 91,
      party_name: 'Current Supplier',
      party_email: null,
      party_phone: '',
      party_address: null,
      vendor_id: 52,
      vendor_sync_uuid: 'vendor-current',
    });
    for (const key of ['customer_id', 'customer_sync_uuid', 'email', 'phone', 'address'])
      expect(merged).not.toHaveProperty(key);
  });

  it('removes every stale flat party projection when a v1 snapshot has party null', () => {
    const merged = mergePulledRecord(
      'vouchers',
      {
        sync_uuid: 'invoice-without-party',
        invoice_snapshot: { version: 1, party: null },
      },
      {
        party_type: 'customer',
        party_id: 31,
        party_sync_uuid: 'customer-stale',
        party_ledger_account_id: 84,
        party_name: 'Stale Customer',
        party_email: 'private@stale.test',
        party_phone: '08000000000',
        party_address: 'Stale address',
        customer_id: 31,
        customer_sync_uuid: 'customer-stale',
        vendor_id: 44,
        vendor_sync_uuid: 'vendor-stale',
        email: 'legacy@stale.test',
        phone: '07000000000',
        address: 'Legacy address',
      },
    );

    expect(merged.invoice_snapshot).toEqual({ version: 1, party: null });
    for (const key of [
      'party_type',
      'party_id',
      'party_sync_uuid',
      'party_ledger_account_id',
      'party_name',
      'party_email',
      'party_phone',
      'party_address',
      'customer_id',
      'customer_sync_uuid',
      'vendor_id',
      'vendor_sync_uuid',
      'email',
      'phone',
      'address',
    ])
      expect(merged).not.toHaveProperty(key);
  });

  it('does not apply voucher reconciliation to another table', () => {
    const incoming = { sync_uuid: 'quotation-1', quotation_number: 'QT-8' };
    const existing = {
      sync_uuid: 'quotation-1',
      customer_sync_uuid: 'customer-1',
      items: [{ product_sync_uuid: 'product-1' }],
    };

    const result = mergePulledRecord('quotations', incoming, existing);

    expect(result).toBe(incoming);
    expect(result).not.toHaveProperty('items');
    expect(result).not.toHaveProperty('customer_sync_uuid');
  });

  it('formats structured validation details into an actionable push error', () => {
    expect(
      pushError({
        error_code: 'validation_failed',
        error_message: 'Invoice payload failed validation',
        errors: {
          voucher_date: ['The voucher date is outside the active financial year.'],
          'items.0.discount': 'Discount cannot exceed the line amount.',
          ignored: [],
        },
      }),
    ).toBe(
      'Invoice payload failed validation | The voucher date is outside the active financial year. | Discount cannot exceed the line amount.',
    );
    expect(pushError({ error_code: 'product_not_found' })).toBe('product_not_found');
    expect(pushError({})).toBeNull();
  });

  it('builds search text from reconciled primitive metadata', () => {
    expect(
      searchTextFor({
        voucher_number: 'INV-0018',
        party_name: 'ABC Stores',
        total_amount: 125000,
        items: [{ description: 'not indexed at this layer' }],
      }),
    ).toBe('inv-0018 abc stores 125000');
  });
});
