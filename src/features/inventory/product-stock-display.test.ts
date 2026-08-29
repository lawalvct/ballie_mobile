import { formatStockQuantity, productStockDisplay } from './product-stock-display';

describe('product stock display', () => {
  it('formats stock quantities with thousands separators', () => {
    expect(formatStockQuantity(2_000_000)).toBe('2,000,000');
    expect(formatStockQuantity(12_345.625)).toBe('12,345.625');
  });

  it('shows the synced current quantity for stock-tracked items', () => {
    expect(
      productStockDisplay({
        type: 'item',
        maintain_stock: true,
        current_stock: '2000.00',
        reorder_level: 10,
      }),
    ).toEqual({ label: '2,000 in stock', tone: 'positive' });
  });

  it('marks low and depleted stock clearly', () => {
    expect(productStockDisplay({ current_stock: 4, reorder_level: 5 }).tone).toBe('warning');
    expect(productStockDisplay({ current_stock: 0, reorder_level: 5 })).toEqual({
      label: '0 in stock',
      tone: 'danger',
    });
  });

  it('does not show a stock quantity for services or untracked items', () => {
    expect(productStockDisplay({ type: 'service', current_stock: 20 })).toEqual({
      label: 'Service',
      tone: 'service',
    });
    expect(productStockDisplay({ type: 'item', maintain_stock: '0' })).toEqual({
      label: 'Stock not tracked',
      tone: 'muted',
    });
  });
});
