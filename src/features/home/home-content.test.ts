import {
  countLowStockProducts,
  homeInvoiceDraftDetails,
  homeQuickActionKeys,
} from './home-content';

describe('home content', () => {
  it('offers owners the complete daily action set', () => {
    expect(homeQuickActionKeys({ sessionRole: 'OWNER' })).toEqual(['sale', 'receipt', 'payment']);
  });

  it('only exposes actions granted by mobile and accounting access', () => {
    expect(homeQuickActionKeys({ pushableTables: ['vouchers'] })).toEqual(['sale']);
    expect(homeQuickActionKeys({ permissions: ['accounting.vouchers.manage'] })).toEqual([
      'receipt',
      'payment',
    ]);
    expect(homeQuickActionKeys({ permissions: ['dashboard.view'] })).toEqual([]);
  });

  it('counts only stock-managed products with usable quantities', () => {
    expect(
      countLowStockProducts([
        { data: { maintain_stock: true, current_stock: 2, reorder_level: 5 } },
        { data: { maintain_stock: true, current_stock: 5, minimum_stock_level: 5 } },
        { data: { maintain_stock: true, current_stock: 8, reorder_level: 5 } },
        { data: { maintain_stock: false, current_stock: 0, reorder_level: 5 } },
        { data: { maintain_stock: true } },
      ]),
    ).toBe(2);
  });

  it('builds concise copy for a resumable invoice', () => {
    expect(
      homeInvoiceDraftDetails(
        { partyName: 'Acme Stores', voucherTypeName: 'Sales invoice' },
        '2026-08-28T09:45:00.000Z',
        new Date('2026-08-28T10:00:00.000Z'),
      ),
    ).toEqual({
      partyName: 'Acme Stores',
      voucherTypeName: 'Sales invoice',
      savedLabel: 'Saved 15m ago',
    });
  });
});
