import {
  buildStockJournalPayload,
  buildStockJournalApiPayload,
  hasStockJournalErrors,
  normalizeLinesForEntryType,
  validateStockJournalForm,
  type StockJournalFormValues,
} from '@/features/inventory/stock-journal-form';

const values = (overrides: Partial<StockJournalFormValues> = {}): StockJournalFormValues => ({
  entryType: 'adjustment',
  date: '2026-08-29',
  reference: '',
  narration: 'Cycle count correction',
  fromLocation: '',
  toLocation: '',
  productionBatchNumber: '',
  workOrderNumber: '',
  productionShift: '',
  machineName: '',
  productionStartTime: '',
  productionEndTime: '',
  productionNotes: '',
  lines: [
    {
      productSyncUuid: '3da824ac-4878-42b2-9778-b73f7da409b9',
      name: 'Paper roll',
      movementType: 'in',
      quantity: '2,000',
      rate: '150.50',
      batchNumber: 'LOT-1',
      expiryDate: '',
      remarks: '',
    },
  ],
  ...overrides,
});

describe('stock journal form', () => {
  it('normalizes fixed-direction workflows', () => {
    const lines = values().lines;
    expect(normalizeLinesForEntryType(lines, 'consumption')[0].movementType).toBe('out');
    expect(normalizeLinesForEntryType(lines, 'transfer')[0].movementType).toBe('out');
    expect(normalizeLinesForEntryType(lines, 'adjustment')[0].movementType).toBe('in');
  });

  it('requires transfer endpoints and valid positive line values', () => {
    const errors = validateStockJournalForm(
      values({
        entryType: 'transfer',
        fromLocation: 'same',
        toLocation: 'same',
        lines: [{ ...values().lines[0], quantity: '0', rate: '-1' }],
      }),
    );
    expect(errors.locations).toContain('different');
    expect(errors.lines[0]).toEqual({
      quantity: 'Enter a quantity greater than zero.',
      rate: 'Enter a valid rate of zero or more.',
    });
    expect(hasStockJournalErrors(errors)).toBe(true);
  });

  it('requires both sides of a production run', () => {
    const errors = validateStockJournalForm(values({ entryType: 'production' }));
    expect(errors.items).toContain('raw material');
  });

  it('builds the mobile draft payload and removes amount separators', () => {
    const form = values({
      entryType: 'production',
      fromLocation: 'from-uuid',
      toLocation: 'to-uuid',
      productionBatchNumber: 'BATCH-9',
      productionStartTime: '08:30',
      productionEndTime: '11:00',
      lines: [
        { ...values().lines[0], movementType: 'out' },
        {
          ...values().lines[0],
          productSyncUuid: 'finished-uuid',
          name: 'Finished bag',
          movementType: 'in',
          quantity: '1,000',
        },
      ],
    });
    const payload = buildStockJournalPayload(form, 'STK-MOBILE-1');
    expect(payload.production_started_at).toBe('08:30');
    expect(payload.production_batch_number).toBe('BATCH-9');
    expect(payload.items[0].quantity).toBe(2000);
    expect(payload.items[1].movement_type).toBe('in');
  });

  it('builds the server-id payload used to update and post an online draft', () => {
    const form = values({
      entryType: 'transfer',
      fromLocation: 'from-sync',
      toLocation: 'to-sync',
    });
    const payload = buildStockJournalApiPayload(
      form,
      {
        productServerIds: { '3da824ac-4878-42b2-9778-b73f7da409b9': 91 },
        fromLocationId: 12,
        toLocationId: 13,
      },
      'save_and_post',
    );
    expect(payload.action).toBe('save_and_post');
    expect(payload.from_stock_location_id).toBe(12);
    expect(payload.items[0]).toMatchObject({ product_id: 91, movement_type: 'out' });
  });
});
