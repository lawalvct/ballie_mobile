import {
  INVENTORY_REPORT_KEYS,
  defaultInventoryReportFilters,
  inventoryReportQuery,
  inventoryBinCardHref,
  normalizeInventoryReportData,
  validateInventoryReportFilters,
} from './inventory-report-model';

describe('inventory report model', () => {
  it('builds a Bin Card route for the selected Stock Summary product', () => {
    expect(inventoryBinCardHref('product 42')).toBe(
      '/inventory/reports/reports.inventory.bin_card?productId=product%2042',
    );
  });

  it('builds report-specific API filters without empty optional values', () => {
    const filters = {
      ...defaultInventoryReportFilters(new Date(2026, 7, 29)),
      search: '  coke  ',
      stockStatus: 'low_stock' as const,
    };

    expect(inventoryReportQuery(INVENTORY_REPORT_KEYS.stockSummary, filters, 2)).toEqual({
      page: 2,
      per_page: 20,
      as_of_date: '2026-08-29',
      category_id: undefined,
      stock_status: 'low_stock',
      search: 'coke',
    });
  });

  it('normalizes paginator records, options and summary data', () => {
    const result = normalizeInventoryReportData({
      summary: { total_products: 3 },
      categories: [{ id: 7, name: 'Drinks' }],
      records: {
        current_page: 2,
        last_page: 4,
        from: 21,
        to: 22,
        total: 62,
        data: [
          { id: 1, name: 'Coke' },
          { id: 2, name: 'Fanta' },
        ],
      },
    });

    expect(result.summary.total_products).toBe(3);
    expect(result.categories).toEqual([{ id: '7', name: 'Drinks' }]);
    expect(result.records).toHaveLength(2);
    expect(result.pagination).toEqual({
      currentPage: 2,
      lastPage: 4,
      from: 21,
      to: 22,
      total: 62,
    });
  });

  it('validates date ranges before loading movement reports', () => {
    const filters = {
      ...defaultInventoryReportFilters(new Date(2026, 7, 29)),
      fromDate: '2026-08-30',
      toDate: '2026-08-01',
    };

    expect(validateInventoryReportFilters(INVENTORY_REPORT_KEYS.stockMovement, filters)).toBe(
      'The start date must not be after the end date.',
    );
  });
});
