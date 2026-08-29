import { buildInventoryOverview } from '@/features/inventory/inventory-overview';

describe('inventory overview', () => {
  it('separates low and out-of-stock products and estimates stock value', () => {
    const overview = buildInventoryOverview([
      {
        data: {
          current_stock: 4,
          reorder_level: 5,
          purchase_rate: 250,
          maintain_stock: true,
          is_active: true,
        },
      },
      {
        data: {
          current_stock: 0,
          reorder_level: 3,
          purchase_rate: 800,
          maintain_stock: true,
          is_active: true,
        },
      },
      {
        data: {
          current_stock: 10,
          reorder_level: 2,
          purchase_rate: 100,
          maintain_stock: true,
          is_active: true,
        },
      },
    ]);

    expect(overview).toEqual({
      totalProducts: 3,
      lowStockProducts: 1,
      outOfStockProducts: 1,
      estimatedStockValue: 2_000,
    });
  });

  it('excludes services from stock figures and inactive products from alerts', () => {
    const overview = buildInventoryOverview([
      {
        data: {
          current_stock: 0,
          reorder_level: 4,
          purchase_rate: 500,
          maintain_stock: false,
        },
      },
      {
        data: {
          current_stock: 1,
          reorder_level: 5,
          purchase_rate: 100,
          maintain_stock: true,
          is_active: false,
        },
      },
    ]);

    expect(overview.totalProducts).toBe(2);
    expect(overview.lowStockProducts).toBe(0);
    expect(overview.outOfStockProducts).toBe(0);
    expect(overview.estimatedStockValue).toBe(100);
  });

  it('accepts compatible quantity, cost and boolean field formats', () => {
    const overview = buildInventoryOverview([
      {
        data: {
          stock_quantity: '3',
          minimum_stock_level: '3',
          cost_price: '1,000',
          maintain_stock: '1',
          status: 'active',
        },
      },
    ]);

    expect(overview.lowStockProducts).toBe(1);
    expect(overview.estimatedStockValue).toBe(3_000);
  });
});
