import {
  buildPhysicalStockPayload,
  isCountableProduct,
  physicalStockDifferenceLabel,
  quantityFromInput,
  validatePhysicalStockForm,
  type PhysicalStockLine,
} from './physical-stock-form';

const line = (values: Partial<PhysicalStockLine> = {}): PhysicalStockLine => ({
  productSyncUuid: 'product-1',
  name: 'Rice',
  bookQuantity: 2_000,
  physicalQuantity: '1,950',
  batchNumber: '',
  expiryDate: '',
  remarks: '',
  ...values,
});

describe('physical stock form', () => {
  it('accepts formatted quantities and explains the calculated difference', () => {
    expect(quantityFromInput('2,000.5')).toBe(2000.5);
    expect(physicalStockDifferenceLabel(line())).toBe('-50 shortage');
    expect(physicalStockDifferenceLabel(line({ physicalQuantity: '2,030' }))).toBe('+30 surplus');
    expect(physicalStockDifferenceLabel(line({ physicalQuantity: '2,000' }))).toBe(
      'Matches book quantity',
    );
  });

  it('keeps services, inactive products and untracked products out of counts', () => {
    expect(isCountableProduct({ type: 'item', maintain_stock: true, is_active: true })).toBe(true);
    expect(isCountableProduct({ type: 'service', maintain_stock: true })).toBe(false);
    expect(isCountableProduct({ type: 'item', maintain_stock: false })).toBe(false);
    expect(isCountableProduct({ type: 'item', is_active: false })).toBe(false);
  });

  it('requires every product to have an actual non-negative count', () => {
    expect(validatePhysicalStockForm({ date: '2026-08-29', lines: [line()] })).toBeNull();
    expect(
      validatePhysicalStockForm({
        date: '2026-08-29',
        lines: [line({ physicalQuantity: '' })],
      }),
    ).toBe('Enter a physical quantity of zero or more for Rice.');
    expect(
      validatePhysicalStockForm({
        date: '2026-08-29',
        lines: [line(), line()],
      }),
    ).toBe('Each product can appear only once in a physical count.');
  });

  it('includes documented batch and expiry fields in the mobile draft payload', () => {
    const payload = buildPhysicalStockPayload({
      date: '2026-08-29',
      reference: ' COUNT-A ',
      remarks: 'Annual count',
      locationSyncUuid: 'location-1',
      clientCountNumber: 'COUNT-1',
      submitForApproval: true,
      lines: [line({ batchNumber: 'B-20', expiryDate: '2027-01-31' })],
    });

    expect(payload.items[0]).toMatchObject({
      observed_book_quantity: 2000,
      physical_quantity: 1950,
      batch_number: 'B-20',
      expiry_date: '2027-01-31',
    });
    expect(payload.reference_number).toBe('COUNT-A');
    expect(payload.stock_location_sync_uuid).toBe('location-1');
    expect(payload.status).toBe('pending');
    expect(payload.submit_for_approval).toBe(true);
  });

  it('keeps a normal save as a draft', () => {
    const payload = buildPhysicalStockPayload({
      date: '2026-08-29',
      reference: '',
      remarks: '',
      locationSyncUuid: '',
      lines: [line()],
    });

    expect(payload.status).toBe('draft');
    expect(payload.submit_for_approval).toBe(false);
  });
});
