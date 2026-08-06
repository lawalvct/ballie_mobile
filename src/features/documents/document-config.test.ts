import { documentConfigs, isDocumentKind, lineTotal } from '@/features/documents/document-config';

describe('document configuration', () => {
  it('maps supported document routes to the correct sync tables', () => {
    expect(documentConfigs.invoices.table).toBe('vouchers');
    expect(documentConfigs.quotations.table).toBe('quotations');
    expect(isDocumentKind('invoices')).toBe(true);
    expect(isDocumentKind('purchase-orders')).toBe(false);
  });

  it('calculates offline line totals and never returns a negative amount', () => {
    expect(lineTotal({ productSyncUuid: 'p-1', name: 'Item', quantity: '3', rate: '250', discount: '50' })).toBe(700);
    expect(lineTotal({ productSyncUuid: 'p-1', name: 'Item', quantity: '1', rate: '100', discount: '150' })).toBe(0);
  });
});
