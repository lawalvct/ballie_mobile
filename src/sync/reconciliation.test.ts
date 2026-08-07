import {
  invoiceMetadata,
  mergePulledRecord,
  mergePushAcknowledgement,
  pushError,
  searchTextFor,
} from '@/sync/reconciliation';

describe('sync reconciliation', () => {
  it('merges an official voucher acknowledgement without losing local lines or party', () => {
    const items = [{
      product_sync_uuid: 'product-1',
      description: 'Packaging carton',
      quantity: 2,
      rate: 12500,
    }];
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
    const inventoryItems = [{
      product_sync_uuid: 'product-2',
      description: 'Delivery service',
      quantity: 1,
      rate: 25000,
    }];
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
    expect(pushError({
      error_code: 'validation_failed',
      error_message: 'Invoice payload failed validation',
      errors: {
        voucher_date: ['The voucher date is outside the active financial year.'],
        'items.0.discount': 'Discount cannot exceed the line amount.',
        ignored: [],
      },
    })).toBe(
      'Invoice payload failed validation | The voucher date is outside the active financial year. | Discount cannot exceed the line amount.',
    );
    expect(pushError({ error_code: 'product_not_found' })).toBe('product_not_found');
    expect(pushError({})).toBeNull();
  });

  it('builds search text from reconciled primitive metadata', () => {
    expect(searchTextFor({
      voucher_number: 'INV-0018',
      party_name: 'ABC Stores',
      total_amount: 125000,
      items: [{ description: 'not indexed at this layer' }],
    })).toBe('inv-0018 abc stores 125000');
  });
});
